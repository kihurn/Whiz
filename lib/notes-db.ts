import 'server-only';
import { db, saveUser } from './db';
import type { PageKind } from './note-quality';
import { readLinks, type PageLink } from './page-links';

// Shared study library: subjects, documents, and pages are shared across all allowed users.
// user_id on subjects/documents records who added them; callers check session / owner permissions.

export async function usedBytes(): Promise<number> {
  const rows = await db()`select coalesce(sum(bytes), 0)::float8 as n from documents where blob_path not like 'imported:%'`;
  return Number(rows[0].n);
}

// Null when the shared library already has a subject of that name (any capitalisation).
export async function createSubjectRow(userId: string, name: string): Promise<string | null> {
  await saveUser(userId, null);
  const rows = await db()`insert into subjects (user_id, name)
    select ${userId}, ${name}
    where not exists (select 1 from subjects where lower(name) = lower(${name}))
    returning id`;
  return (rows[0]?.id as string | undefined) ?? null;
}

export type NewDocument = { userId: string; subjectId: string; title: string; blobPath: string; hash: string; pages: number; bytes: number };

// One statement: the document and its stage (chapter, last in the subject) appear together or not at all.
export async function addDocument(d: NewDocument) {
  await saveUser(d.userId, null);
  const chapterId = crypto.randomUUID();
  const sql = db();
  const rows = await sql`with s as (select id from subjects where id = ${d.subjectId}),
    doc as (
      insert into documents (user_id, subject_id, chapter_id, title, blob_path, file_hash, pages, bytes)
      select ${d.userId}, s.id, ${chapterId}::uuid, ${d.title}, ${d.blobPath}, ${d.hash}, ${d.pages}, ${d.bytes} from s
      on conflict (file_hash) do nothing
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
  const [existing] = await sql`select id, title, blob_path from documents where file_hash = ${d.hash}`;
  return { status: 'duplicate' as const, id: existing.id as string, title: existing.title as string, blobPath: existing.blob_path as string };
}

// Null when the lecture does not exist.
export async function loadDocument(id: string) {
  const rows = await db()`select id, subject_id, blob_path, bytes::float8 as bytes, file_hash, title from documents where id = ${id}`;
  const r = rows[0];
  if (!r) return null;
  const blobPath = r.blob_path as string;
  return {
    id: r.id as string,
    subjectId: r.subject_id as string,
    blobPath,
    hasPdf: !blobPath.startsWith('imported:'),
    bytes: Number(r.bytes),
    hash: r.file_hash as string,
    title: r.title as string,
  };
}

export type SavedPageRow = { pageNo: number; text: string; source: 'layer' | 'ocr'; quality: number; kind: PageKind; links: PageLink[] };

// Saves page text for a shared lecture. A page the owner edited (or the AI read) is never overwritten.
// Returns how many rows were written; 0 when the lecture does not exist.
export async function savePages(documentId: string, pages: SavedPageRow[]): Promise<number> {
  const rows = await db()`with d as (select id from documents where id = ${documentId}),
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

export async function documentPages(documentId: string): Promise<number | null> {
  const rows = await db()`select pages from documents where id = ${documentId}`;
  return rows[0] ? (rows[0].pages as number) : null;
}

// Shared lectures whose reading did not finish. documents.reviewed means "read to the end".
export async function unreadDocuments() {
  const rows = await db()`select d.id, d.title, d.pages from documents d
    where not d.reviewed or (select count(*) from note_pages n where n.document_id = d.id) < d.pages
    order by d.created_at`;
  return rows.map(r => ({ id: r.id as string, title: r.title as string, pages: r.pages as number }));
}

export type StageNotes = {
  chapterId: string;
  title: string;
  chapterTitle: string;
  doc: { id: string; pages: number; saved: number; flagged: number; reviewed: boolean; ready: boolean } | null;
};

// The subject's stages, each with its lecture if it has one. Null when the subject does not exist.
export async function subjectStages(subjectId: string) {
  const sql = db();
  const [subject] = await sql`select name from subjects where id = ${subjectId}`;
  if (!subject) return null;
  const rows = await sql`select c.id as chapter_id, c.title, coalesce(nullif(trim(c.unit_title), ''), c.title) as chapter_title,
      d.id as doc_id, d.pages, d.reviewed, exists (select 1 from note_sections x where x.document_id = d.id) as ready,
      (select count(*) from note_pages n where n.document_id = d.id)::int as saved,
      (select count(*) from note_pages n where n.document_id = d.id and n.source in ('layer', 'ocr') and n.quality < 0.5)::int as flagged
    from chapters c left join documents d on d.chapter_id = c.id
    where c.subject_id = ${subjectId} order by c.order_index, c.id`;
  const stages: StageNotes[] = rows.map(r => ({
    chapterId: r.chapter_id as string,
    title: r.title as string,
    chapterTitle: r.chapter_title as string,
    doc: r.doc_id ? { id: r.doc_id as string, pages: r.pages as number, saved: r.saved as number, flagged: r.flagged as number, reviewed: r.reviewed as boolean, ready: r.ready as boolean } : null,
  }));
  return { name: subject.name as string, stages };
}

export async function loadChapterDocuments(subjectId: string, chapterTitle: string) {
  const sql = db();
  const [subject] = await sql`select name from subjects where id = ${subjectId}`;
  if (!subject) return null;
  const docs = await sql`select c.id as chapter_id, c.title as stage_title, d.id as doc_id, d.pages, d.reviewed, d.blob_path
    from chapters c
    left join documents d on d.chapter_id = c.id
    where c.subject_id = ${subjectId}
      and coalesce(nullif(trim(c.unit_title), ''), c.title) = ${chapterTitle}
    order by c.order_index, c.id`;
  if (docs.length === 0) return null;
  return {
    subjectName: subject.name as string,
    chapterTitle,
    items: docs.map(d => ({
      chapterId: d.chapter_id as string,
      stageTitle: d.stage_title as string,
      docId: (d.doc_id as string | null) ?? null,
      pages: (d.pages as number | null) ?? 0,
      hasPdf: d.blob_path ? !(d.blob_path as string).startsWith('imported:') : false,
    })),
  };
}

export type SourceRow = { id: string; title: string; pages: number; saved: number; flagged: number; reviewed: boolean; ready: boolean; bytes: number; hasPdf: boolean };

export async function subjectSources(subjectId: string) {
  const sql = db();
  const [subject] = await sql`select name from subjects where id = ${subjectId}`;
  if (!subject) return null;
  const rows = await sql`select d.id, d.title, d.pages, d.reviewed, d.bytes::float8 as bytes, d.blob_path,
      exists (select 1 from note_sections x where x.document_id = d.id) as ready,
      (select count(*) from note_pages n where n.document_id = d.id)::int as saved,
      (select count(*) from note_pages n where n.document_id = d.id and n.source in ('layer', 'ocr') and n.quality < 0.5)::int as flagged
    from documents d where d.subject_id = ${subjectId} order by d.created_at`;
  const sources: SourceRow[] = rows.map(r => ({
    id: r.id as string, title: r.title as string, pages: r.pages as number, saved: r.saved as number,
    flagged: r.flagged as number, reviewed: r.reviewed as boolean, ready: r.ready as boolean, bytes: Number(r.bytes),
    hasPdf: !(r.blob_path as string).startsWith('imported:'),
  }));
  return { name: subject.name as string, sources };
}

export type NotePageRow = { pageNo: number; text: string; source: 'layer' | 'ocr' | 'ai' | 'edited'; quality: number; kind: PageKind; links: PageLink[] };

// One lecture with its saved page text. Null when it does not exist.
export async function documentWithPages(documentId: string) {
  const sql = db();
  const [d] = await sql`select d.id, d.title, d.pages, d.reviewed, d.subject_id, d.chapter_id, d.blob_path, s.name as subject_name
    from documents d join subjects s on s.id = d.subject_id where d.id = ${documentId}`;
  if (!d) return null;
  const rows = await sql`select page_no, text, source, quality, kind, links from note_pages where document_id = ${documentId} order by page_no`;
  const pages: NotePageRow[] = rows.map(r => ({ pageNo: r.page_no as number, text: r.text as string, source: r.source as NotePageRow['source'], quality: Number(r.quality), kind: r.kind as PageKind, links: readLinks(r.links) }));
  return {
    id: d.id as string, title: d.title as string, pages: d.pages as number, reviewed: d.reviewed as boolean,
    subjectId: d.subject_id as string, chapterId: (d.chapter_id as string | null) ?? null,
    hasPdf: !(d.blob_path as string).startsWith('imported:'),
    subjectName: d.subject_name as string, saved: pages,
  };
}

// The owner's edit of one page. False when the lecture does not exist.
export async function saveEditedText(documentId: string, pageNo: number, text: string): Promise<boolean> {
  const rows = await db()`with d as (select id from documents where id = ${documentId} and ${pageNo} <= pages),
    w as (
      insert into note_pages (document_id, page_no, text, source, quality)
      select d.id, ${pageNo}, ${text}, 'edited', 1 from d
      on conflict (document_id, page_no) do update set text = excluded.text, source = 'edited', quality = 1
      returning 1
    )
    select count(*)::int as n from w`;
  return rows[0].n > 0;
}

// The browser has read every page, OCR included: the notes may be written. False while pages are missing.
export async function finishReading(documentId: string): Promise<boolean> {
  const rows = await db()`update documents d set reviewed = true where d.id = ${documentId}
    and (select count(*) from note_pages n where n.document_id = d.id) >= d.pages returning d.id`;
  return rows.length > 0;
}
