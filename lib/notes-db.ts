import 'server-only';
import { db, saveUser } from './db';

// Every query is scoped by the signed-in user's id.

export async function usedBytes(userId: string): Promise<number> {
  const rows = await db()`select coalesce(sum(bytes), 0)::float8 as n from documents where user_id = ${userId}`;
  return Number(rows[0].n);
}

// Null when the user already has a subject of that name (any capitalisation).
export async function createSubjectRow(userId: string, name: string): Promise<string | null> {
  await saveUser(userId, null);
  const rows = await db()`insert into subjects (user_id, name)
    select ${userId}, ${name}
    where not exists (select 1 from subjects where user_id = ${userId} and lower(name) = lower(${name}))
    returning id`;
  return (rows[0]?.id as string | undefined) ?? null;
}

export type NewDocument = { userId: string; subjectId: string; title: string; blobPath: string; hash: string; pages: number; bytes: number };

// One statement: the document and its stage (chapter, last in the subject) appear together or not at all.
export async function addDocument(d: NewDocument) {
  const chapterId = crypto.randomUUID();
  const sql = db();
  const rows = await sql`with s as (select id from subjects where id = ${d.subjectId} and user_id = ${d.userId}),
    doc as (
      insert into documents (user_id, subject_id, chapter_id, title, blob_path, file_hash, pages, bytes)
      select ${d.userId}, s.id, ${chapterId}::uuid, ${d.title}, ${d.blobPath}, ${d.hash}, ${d.pages}, ${d.bytes} from s
      on conflict (user_id, file_hash) do nothing
      returning id
    ),
    ch as (
      insert into chapters (id, subject_id, title, order_index)
      select ${chapterId}::uuid, s.id, ${d.title},
        coalesce((select max(order_index) + 1 from chapters where subject_id = s.id), 0)
      from s, doc returning id
    )
    select (select id from doc) as document_id, (select id from ch) as chapter_id, (select count(*) from s)::int as subjects`;
  if (rows[0].document_id) return { status: 'created' as const, documentId: rows[0].document_id as string, chapterId };
  if (!rows[0].subjects) return { status: 'no-subject' as const };
  const [existing] = await sql`select id, title, blob_path from documents where user_id = ${d.userId} and file_hash = ${d.hash}`;
  return { status: 'duplicate' as const, id: existing.id as string, title: existing.title as string, blobPath: existing.blob_path as string };
}

// Null when the lecture is not this user's.
export async function loadDocument(userId: string, id: string) {
  const rows = await db()`select id, blob_path, bytes::float8 as bytes, file_hash, title from documents where id = ${id} and user_id = ${userId}`;
  const r = rows[0];
  return r ? { id: r.id as string, blobPath: r.blob_path as string, bytes: Number(r.bytes), hash: r.file_hash as string, title: r.title as string } : null;
}

// Drops the lecture and its page text. Its stage goes too unless it has questions; then chapterKept is true.
export async function removeDocument(userId: string, id: string) {
  const rows = await db()`with d as (delete from documents where id = ${id} and user_id = ${userId} returning chapter_id),
    c as (
      delete from chapters where id in (select chapter_id from d)
        and not exists (select 1 from questions q where q.chapter_id = chapters.id)
      returning id
    )
    select (select count(*) from d)::int as deleted, (select count(chapter_id) from d)::int as had_chapter,
      (select count(*) from c)::int as chapter_deleted`;
  return { deleted: rows[0].deleted > 0, chapterKept: rows[0].had_chapter > 0 && rows[0].chapter_deleted === 0 };
}

export type SavedPageRow = { pageNo: number; text: string; source: 'layer' | 'ocr'; quality: number };

// Saves page text for one of this user's lectures. A page the owner edited (or the AI read) is never overwritten.
// Returns how many rows were written; 0 when the lecture is not this user's.
export async function savePages(userId: string, documentId: string, pages: SavedPageRow[]): Promise<number> {
  const rows = await db()`with d as (select id from documents where id = ${documentId} and user_id = ${userId}),
    w as (
      insert into note_pages (document_id, page_no, text, source, quality)
      select d.id, (p->>'pageNo')::int, p->>'text', p->>'source', (p->>'quality')::real
      from d, jsonb_array_elements(${JSON.stringify(pages)}::jsonb) p
      on conflict (document_id, page_no) do update set text = excluded.text, source = excluded.source, quality = excluded.quality
        where note_pages.source in ('layer', 'ocr')
      returning 1
    )
    select count(*)::int as n from w`;
  return rows[0].n as number;
}

export async function documentPages(userId: string, documentId: string): Promise<number | null> {
  const rows = await db()`select pages from documents where id = ${documentId} and user_id = ${userId}`;
  return rows[0] ? (rows[0].pages as number) : null;
}

// Lectures whose reading did not finish (fewer saved pages than pages in the PDF).
export async function unreadDocuments(userId: string) {
  const rows = await db()`select d.id, d.title, d.pages from documents d
    where d.user_id = ${userId} and (select count(*) from note_pages n where n.document_id = d.id) < d.pages
    order by d.created_at`;
  return rows.map(r => ({ id: r.id as string, title: r.title as string, pages: r.pages as number }));
}
