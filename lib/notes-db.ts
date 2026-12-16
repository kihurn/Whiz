import 'server-only';
import { db, saveUser } from './db';
import type { PageKind } from './note-quality';
import { readLinks, type PageLink } from './page-links';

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

export type SavedPageRow = { pageNo: number; text: string; source: 'layer' | 'ocr'; quality: number; kind: PageKind; links: PageLink[] };

// Saves page text for one of this user's lectures. A page the owner edited (or the AI read) is never overwritten.
// Returns how many rows were written; 0 when the lecture is not this user's.
export async function savePages(userId: string, documentId: string, pages: SavedPageRow[]): Promise<number> {
  const rows = await db()`with d as (select id from documents where id = ${documentId} and user_id = ${userId}),
    w as (
      insert into note_pages (document_id, page_no, text, source, quality, kind, links)
      select d.id, (p->>'pageNo')::int, p->>'text', p->>'source', (p->>'quality')::real, p->>'kind', p->'links'
      from d, jsonb_array_elements(${JSON.stringify(pages)}::jsonb) p
      on conflict (document_id, page_no) do update set text = excluded.text, source = excluded.source, quality = excluded.quality,
        kind = excluded.kind, links = excluded.links
        where note_pages.source in ('layer', 'ocr')
      returning 1
    )
    select count(*)::int as n from w`;
  return rows[0].n as number;
}

// Re-scan: sets kind and links only. Text, source and quality are never touched, edits included.
// Returns how many pages changed; 0 when the lecture is not this user's.
export async function saveScan(userId: string, documentId: string, pages: { pageNo: number; kind: PageKind; links: PageLink[] }[]): Promise<number> {
  const rows = await db()`with d as (select id from documents where id = ${documentId} and user_id = ${userId}),
    w as (
      update note_pages n set kind = p->>'kind', links = p->'links'
      from d, jsonb_array_elements(${JSON.stringify(pages)}::jsonb) p
      where n.document_id = d.id and n.page_no = (p->>'pageNo')::int
      returning 1
    )
    select count(*)::int as n from w`;
  return rows[0].n as number;
}

// Text of the pages that OCR or AI read, by page number: a re-scan classifies those from what was read, not from the empty text layer.
export async function readText(userId: string, documentId: string): Promise<Map<number, string>> {
  const rows = await db()`select n.page_no, n.text from note_pages n join documents d on d.id = n.document_id
    where d.id = ${documentId} and d.user_id = ${userId} and n.source in ('ocr', 'ai')`;
  return new Map(rows.map(r => [r.page_no as number, r.text as string]));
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

export type StageNotes = { chapterId: string; title: string; doc: { id: string; pages: number; saved: number; flagged: number; reviewed: boolean } | null };

// The subject's stages, each with its lecture if it has one. Null when the subject is not this user's.
export async function subjectStages(userId: string, subjectId: string) {
  const sql = db();
  const [subject] = await sql`select name from subjects where id = ${subjectId} and user_id = ${userId}`;
  if (!subject) return null;
  const rows = await sql`select c.id as chapter_id, c.title, d.id as doc_id, d.pages, d.reviewed,
      (select count(*) from note_pages n where n.document_id = d.id)::int as saved,
      (select count(*) from note_pages n where n.document_id = d.id and n.source in ('layer', 'ocr') and n.quality < 0.5)::int as flagged
    from chapters c left join documents d on d.chapter_id = c.id and d.user_id = ${userId}
    where c.subject_id = ${subjectId} order by c.order_index`;
  const stages: StageNotes[] = rows.map(r => ({
    chapterId: r.chapter_id as string, title: r.title as string,
    doc: r.doc_id ? { id: r.doc_id as string, pages: r.pages as number, saved: r.saved as number, flagged: r.flagged as number, reviewed: r.reviewed as boolean } : null,
  }));
  return { name: subject.name as string, stages };
}

export type SourceRow = { id: string; title: string; pages: number; saved: number; flagged: number; reviewed: boolean; bytes: number };

export async function subjectSources(userId: string, subjectId: string) {
  const sql = db();
  const [subject] = await sql`select name from subjects where id = ${subjectId} and user_id = ${userId}`;
  if (!subject) return null;
  const rows = await sql`select d.id, d.title, d.pages, d.reviewed, d.bytes::float8 as bytes,
      (select count(*) from note_pages n where n.document_id = d.id)::int as saved,
      (select count(*) from note_pages n where n.document_id = d.id and n.source in ('layer', 'ocr') and n.quality < 0.5)::int as flagged
    from documents d where d.subject_id = ${subjectId} and d.user_id = ${userId} order by d.created_at`;
  const sources: SourceRow[] = rows.map(r => ({
    id: r.id as string, title: r.title as string, pages: r.pages as number, saved: r.saved as number,
    flagged: r.flagged as number, reviewed: r.reviewed as boolean, bytes: Number(r.bytes),
  }));
  return { name: subject.name as string, sources };
}

export type NotePageRow = { pageNo: number; text: string; source: 'layer' | 'ocr' | 'ai' | 'edited'; quality: number; kind: PageKind; links: PageLink[] };

// One lecture with its saved page text. Null when it is not this user's.
export async function documentWithPages(userId: string, documentId: string) {
  const sql = db();
  const [d] = await sql`select d.id, d.title, d.pages, d.reviewed, d.subject_id, s.name as subject_name
    from documents d join subjects s on s.id = d.subject_id where d.id = ${documentId} and d.user_id = ${userId}`;
  if (!d) return null;
  const rows = await sql`select page_no, text, source, quality, kind, links from note_pages where document_id = ${documentId} order by page_no`;
  const pages: NotePageRow[] = rows.map(r => ({ pageNo: r.page_no as number, text: r.text as string, source: r.source as NotePageRow['source'], quality: Number(r.quality), kind: r.kind as PageKind, links: readLinks(r.links) }));
  return { id: d.id as string, title: d.title as string, pages: d.pages as number, reviewed: d.reviewed as boolean, subjectId: d.subject_id as string, subjectName: d.subject_name as string, saved: pages };
}

// The owner's edit of one page. False when the lecture is not this user's.
export async function saveEditedText(userId: string, documentId: string, pageNo: number, text: string): Promise<boolean> {
  const rows = await db()`with d as (select id from documents where id = ${documentId} and user_id = ${userId} and ${pageNo} <= pages),
    w as (
      insert into note_pages (document_id, page_no, text, source, quality)
      select d.id, ${pageNo}, ${text}, 'edited', 1 from d
      on conflict (document_id, page_no) do update set text = excluded.text, source = 'edited', quality = 1
      returning 1
    )
    select count(*)::int as n from w`;
  return rows[0].n > 0;
}

export async function setReviewed(userId: string, documentId: string, reviewed: boolean): Promise<boolean> {
  const rows = await db()`update documents set reviewed = ${reviewed} where id = ${documentId} and user_id = ${userId} returning id`;
  return rows.length > 0;
}

// The lecture of a stage and one saved page of it, for the quiz source sheet.
export async function stagePage(userId: string, chapterId: string, pageNo: number) {
  const rows = await db()`select d.id, d.title, d.subject_id, n.text from documents d
    left join note_pages n on n.document_id = d.id and n.page_no = ${pageNo}
    where d.chapter_id = ${chapterId} and d.user_id = ${userId} and ${pageNo} <= d.pages`;
  const r = rows[0];
  return r ? { documentId: r.id as string, title: r.title as string, subjectId: r.subject_id as string, text: (r.text as string | null) ?? '' } : null;
}
