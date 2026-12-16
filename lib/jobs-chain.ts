// The chain that runs by itself after an upload: notes for a lecture that has been read, then questions and
// flashcards from those notes. Safe to call any number of times: one job of each kind per lecture.
// Pure of Next.js: runs under node --test.
import { createJob, type Exec } from './jobs.ts';
import { planNotes } from './notes-gen.ts';
import { planQuestions } from './questions-gen.ts';

// documents.reviewed means "read to the end": the browser sets it after the last page, OCR included.
export async function startNotesJobs(sql: Exec, fallbackUserId?: string): Promise<void> {
  const docs = await sql(
    `select d.id, d.user_id from documents d where d.reviewed
       and (select count(*) from note_pages n where n.document_id = d.id) >= d.pages
       and not exists (select 1 from generation_jobs j where j.document_id = d.id and j.kind = 'notes')`,
  );
  for (const d of docs) {
    const documentId = d.id as string;
    const owner = (d.user_id as string | undefined) ?? fallbackUserId;
    if (!owner) continue;
    const groups = await planNotes(sql, documentId);
    if (groups.length) await createJob(sql, { userId: owner, documentId, kind: 'notes', total: groups.length, params: { groups } });
  }
}

// Every finished notes job without a questions job gets one.
export async function startQuestionJobs(sql: Exec): Promise<void> {
  const docs = await sql(
    `select n.document_id as id, n.user_id from generation_jobs n
     where n.kind = 'notes' and n.status = 'done' and n.document_id is not null
       and not exists (select 1 from generation_jobs q where q.document_id = n.document_id and q.kind = 'questions')`,
  );
  for (const d of docs) {
    const [owner, documentId] = [d.user_id as string, d.id as string];
    const sections = await planQuestions(sql, documentId);
    if (sections.length) await createJob(sql, { userId: owner, documentId, kind: 'questions', total: sections.length, params: { sections } });
  }
}
