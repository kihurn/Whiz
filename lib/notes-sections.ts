// The written notes of a lecture: what everyone sees, and the owner's small fixes. Every query is held to the
// user's own documents. Pure of Next.js: runs under node --test.
import type { Exec } from './jobs.ts';
import type { Body } from './notes-gen.ts';

export type NoteSection = Body & { id: string; heading: string; sourcePages: number[]; checkReason: string | null };

const section = (r: Record<string, unknown>): NoteSection => {
  const body = r.body as Partial<Body>;
  return {
    id: r.id as string, heading: r.heading as string, sourcePages: r.source_pages as number[],
    paragraphs: body.paragraphs ?? [], bullets: body.bullets ?? [], keyTerms: body.keyTerms ?? [], tables: body.tables ?? [],
    checkReason: r.check_flag ? ((r.check_reason as string | null) ?? 'Please look this section over.') : null,
  };
};

export async function loadNotes(sql: Exec, userId: string, documentId: string): Promise<NoteSection[]> {
  const rows = await sql(
    `select s.* from note_sections s join documents d on d.id = s.document_id
     where d.id = $1 and d.user_id = $2 order by s.batch_number, s.position`,
    [documentId, userId],
  );
  return rows.map(section);
}

// One section that was written from this page, for the quiz source sheet.
export async function loadSection(sql: Exec, userId: string, sectionId: string, pageNo: number) {
  const [r] = await sql(
    `select s.*, d.id as doc_id, d.subject_id, d.title as doc_title from note_sections s join documents d on d.id = s.document_id
     where s.id = $1 and d.user_id = $2 and $3::int = any(s.source_pages)`,
    [sectionId, userId, pageNo],
  );
  return r ? { documentId: r.doc_id as string, subjectId: r.subject_id as string, title: r.doc_title as string, section: section(r) } : null;
}

export type Edit = Pick<NoteSection, 'heading' | 'paragraphs' | 'bullets' | 'keyTerms'>;

// The owner's typing from the browser, bounded. Null when it is not usable.
export function cleanEdit(input: unknown): Edit | null {
  if (!input || typeof input !== 'object') return null;
  const { heading, paragraphs, bullets, keyTerms } = input as Record<string, unknown>;
  const text = (v: unknown) => typeof v === 'string' && v.length <= 2000;
  const tidy = (v: string) => v.replaceAll('\u0000', '').trim();
  const lines = (v: unknown) => (Array.isArray(v) && v.length <= 60 && v.every(text) ? (v as string[]).map(tidy).filter(Boolean) : null);
  const terms = Array.isArray(keyTerms) && keyTerms.length <= 40 && keyTerms.every(k => k && text(k.term) && text(k.definition))
    ? (keyTerms as Edit['keyTerms']).map(k => ({ term: tidy(k.term), definition: tidy(k.definition) })).filter(k => k.term) : null;
  const p = lines(paragraphs);
  const b = lines(bullets);
  if (!text(heading) || !tidy(heading as string) || !p || !b || !terms) return null;
  return { heading: tidy(heading as string).slice(0, 200), paragraphs: p, bullets: b, keyTerms: terms };
}

// Tables are kept as written. The owner has looked, so the tag goes.
export async function saveSection(sql: Exec, userId: string, documentId: string, sectionId: string, edit: Edit): Promise<boolean> {
  const rows = await sql(
    `update note_sections s set heading = $4, body = s.body || $5::jsonb, check_flag = false, check_reason = null
     from documents d where d.id = s.document_id and d.id = $1 and d.user_id = $2 and s.id = $3 returning 1`,
    [documentId, userId, sectionId, edit.heading, JSON.stringify({ paragraphs: edit.paragraphs, bullets: edit.bullets, keyTerms: edit.keyTerms })],
  );
  return rows.length > 0;
}

export async function deleteSection(sql: Exec, userId: string, documentId: string, sectionId: string): Promise<boolean> {
  const rows = await sql(
    `delete from note_sections s using documents d where d.id = s.document_id and d.id = $1 and d.user_id = $2 and s.id = $3 returning 1`,
    [documentId, userId, sectionId],
  );
  return rows.length > 0;
}

// Drops the lecture, its page text and the generated questions nobody has answered. Its stage goes too unless
// something else is left on it (answered or hand-written questions); then chapterKept is true.
export async function removeDocumentRows(sql: Exec, userId: string, documentId: string) {
  const rows = await sql(
    `with d as (delete from documents where id = $1 and user_id = $2 returning chapter_id),
     g as (
       delete from questions q where q.chapter_id in (select chapter_id from d) and q.source = 'generated'
         and not exists (select 1 from attempts a where a.question_id = q.id)),
     c as (
       delete from chapters where id in (select chapter_id from d)
         and not exists (select 1 from questions q where q.chapter_id = chapters.id
           and (q.source is distinct from 'generated' or exists (select 1 from attempts a where a.question_id = q.id)))
       returning id)
     select (select count(*) from d)::int as deleted, (select count(chapter_id) from d)::int as had_chapter,
       (select count(*) from c)::int as chapter_deleted`,
    [documentId, userId],
  );
  const r = rows[0] as { deleted: number; had_chapter: number; chapter_deleted: number };
  return { deleted: r.deleted > 0, chapterKept: r.had_chapter > 0 && r.chapter_deleted === 0 };
}
