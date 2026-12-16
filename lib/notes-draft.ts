// The written notes of a lecture: the owner's draft, approval, and what learners see. Every query is held to the
// user's own documents. Pure of Next.js: runs under node --test.
import type { Exec } from './jobs.ts';
import type { Body } from './notes-gen.ts';

export type NoteSection = Body & { id: string; heading: string; sourcePages: number[]; checkReason: string | null };
export type Draft = { job: { status: string; done: number; total: number } | null; approved: boolean; sections: NoteSection[] };

const section = (r: Record<string, unknown>): NoteSection => {
  const body = r.body as Partial<Body>;
  return {
    id: r.id as string, heading: r.heading as string, sourcePages: r.source_pages as number[],
    paragraphs: body.paragraphs ?? [], bullets: body.bullets ?? [], keyTerms: body.keyTerms ?? [], tables: body.tables ?? [],
    checkReason: r.check_flag ? ((r.check_reason as string | null) ?? 'Please look this section over.') : null,
  };
};

// The newest notes job of one lecture: "Generate again" keeps the older drafts, so nothing else is edited or approved.
const LATEST = `select j.id, j.status, j.done, j.total from generation_jobs j join documents d on d.id = j.document_id
  where d.id = $1 and d.user_id = $2 and j.user_id = $2 and j.kind = 'notes' order by j.created_at desc limit 1`;

export async function draftNotes(sql: Exec, userId: string, documentId: string): Promise<Draft> {
  const [job] = await sql(LATEST, [documentId, userId]);
  if (!job) return { job: null, approved: false, sections: [] };
  const rows = await sql('select * from note_sections where job_id = $1 order by batch_number, position', [job.id]);
  return {
    job: { status: job.status as string, done: job.done as number, total: job.total as number },
    approved: rows.length > 0 && rows.every(r => r.status === 'approved'),
    sections: rows.map(section),
  };
}

// What learners see: approved sections only. A newer draft does not hide them until it is approved in turn.
export async function approvedNotes(sql: Exec, userId: string, documentId: string): Promise<NoteSection[]> {
  const rows = await sql(
    `select s.* from note_sections s join documents d on d.id = s.document_id
     where d.id = $1 and d.user_id = $2 and s.status = 'approved' order by s.batch_number, s.position`,
    [documentId, userId],
  );
  return rows.map(section);
}

// One approved section that was written from this page, for the quiz source sheet.
export async function approvedSection(sql: Exec, userId: string, sectionId: string, pageNo: number) {
  const [r] = await sql(
    `select s.*, d.id as doc_id, d.subject_id, d.title as doc_title from note_sections s join documents d on d.id = s.document_id
     where s.id = $1 and d.user_id = $2 and s.status = 'approved' and $3::int = any(s.source_pages)`,
    [sectionId, userId, pageNo],
  );
  return r ? { documentId: r.doc_id as string, subjectId: r.subject_id as string, title: r.doc_title as string, section: section(r) } : null;
}

// Approves the newest job's sections and returns older ones to draft. Only a finished job: half a lecture is never shown.
export async function approveNotes(sql: Exec, userId: string, documentId: string): Promise<boolean> {
  const rows = await sql(
    `with j as (${LATEST})
     update note_sections s set status = case when s.job_id = j.id then 'approved' else 'draft' end from j
     where s.document_id = $1 and j.status = 'done' and exists (select 1 from note_sections x where x.job_id = j.id)
     returning s.status`,
    [documentId, userId],
  );
  return rows.length > 0;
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

// Saves a section of the newest job. Tables are kept as written. The owner has looked, so the flag goes.
export async function saveSection(sql: Exec, userId: string, documentId: string, sectionId: string, edit: Edit): Promise<boolean> {
  const rows = await sql(
    `with j as (${LATEST})
     update note_sections s set heading = $4, body = s.body || $5::jsonb, check_flag = false, check_reason = null from j
     where s.id = $3 and s.job_id = j.id returning 1`,
    [documentId, userId, sectionId, edit.heading, JSON.stringify({ paragraphs: edit.paragraphs, bullets: edit.bullets, keyTerms: edit.keyTerms })],
  );
  return rows.length > 0;
}
