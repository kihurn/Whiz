// The owner's review of generated questions: the only place that reads drafts. Every statement is held to the
// user's own lecture. Pure of Next.js: runs under node --test.
import type { Exec } from './jobs.ts';
import type { Body } from './notes-gen.ts';

export type ReviewQuestion = {
  id: string; type: string; prompt: string; options: { id: string; text: string }[] | null; answer: string;
  explanation: string; difficulty: 1 | 2 | 3; status: 'draft' | 'approved';
  sourceRef: { sectionId?: string; pageNumber?: number } | null;
};
export type ReviewSection = Body & { id: string; heading: string; sourcePages: number[]; approved: boolean };

export async function reviewItems(sql: Exec, userId: string, documentId: string) {
  const [questions, sections] = await Promise.all([
    sql(
      `select q.id, q.type, q.prompt, q.options, q.correct_answer, q.explanation, q.difficulty, q.status, q.source_ref
       from questions q join documents d on d.chapter_id = q.chapter_id
       where d.id = $1 and d.user_id = $2 and q.source = 'generated'
       order by q.status desc, q.legacy_id`, // drafts before approved
      [documentId, userId],
    ),
    sql(
      `select s.id, s.heading, s.body, s.source_pages, s.status from note_sections s join documents d on d.id = s.document_id
       where d.id = $1 and d.user_id = $2 order by s.batch_number, s.position`,
      [documentId, userId],
    ),
  ]);
  return {
    questions: questions.map((r): ReviewQuestion => ({
      id: r.id as string, type: r.type as string, prompt: r.prompt as string,
      options: r.options as ReviewQuestion['options'], answer: (r.correct_answer as string | null) ?? '',
      explanation: (r.explanation as string | null) ?? '', difficulty: r.difficulty as 1 | 2 | 3,
      status: r.status as ReviewQuestion['status'], sourceRef: r.source_ref as ReviewQuestion['sourceRef'],
    })),
    sections: sections.map((r): ReviewSection => {
      const body = r.body as Partial<Body>;
      return {
        id: r.id as string, heading: r.heading as string, sourcePages: r.source_pages as number[], approved: r.status === 'approved',
        paragraphs: body.paragraphs ?? [], bullets: body.bullets ?? [], keyTerms: body.keyTerms ?? [], tables: body.tables ?? [],
      };
    }),
  };
}

// By id; after the notes were written again, by page (an approved section first). Null when neither resolves.
export function findSection(sections: ReviewSection[], ref: ReviewQuestion['sourceRef']): ReviewSection | null {
  const onPage = sections.filter(s => s.sourcePages.includes(ref?.pageNumber ?? -1));
  return sections.find(s => s.id === ref?.sectionId) ?? onPage.find(s => s.approved) ?? onPage[0] ?? null;
}

export type QuestionEdit = { prompt: string; explanation: string; difficulty: 1 | 2 | 3; options: { id: string; text: string }[] | null; answer: string };

// The owner's typing, held to the stored question's type and option ids. Null when it is not usable.
// The generator's style rules are not applied: the owner has the last word.
export function cleanQuestionEdit(stored: { type: string; options: { id: string }[] | null }, input: unknown): QuestionEdit | null {
  if (!input || typeof input !== 'object') return null;
  const { prompt, explanation, difficulty, options, answer } = input as Record<string, unknown>;
  const text = (v: unknown): v is string => typeof v === 'string' && v.length <= 2000;
  const tidy = (v: string) => v.replaceAll('\u0000', '').trim();
  if (!text(prompt) || !tidy(prompt) || !text(explanation) || !text(answer) || !tidy(answer)) return null;
  if (difficulty !== 1 && difficulty !== 2 && difficulty !== 3) return null;
  const base = { prompt: tidy(prompt), explanation: tidy(explanation), difficulty: difficulty as 1 | 2 | 3 };
  if (!stored.options) return { ...base, options: null, answer: tidy(answer) };
  if (!Array.isArray(options) || options.length !== stored.options.length
    || !options.every((o, i) => o && o.id === stored.options![i].id && text(o.text) && tidy(o.text))) return null;
  const ids = [...new Set(answer.split(','))].sort();
  if (!ids.every(id => stored.options!.some(o => o.id === id)) || (stored.type !== 'multi' && ids.length !== 1)) return null;
  return { ...base, options: (options as { id: string; text: string }[]).map(o => ({ id: o.id, text: tidy(o.text) })), answer: ids.join(',') };
}

// Only the generator's own rows of the user's own lecture stage.
const MINE = `from documents d where d.chapter_id = q.chapter_id and d.user_id = $2 and q.id = $1 and q.source = 'generated'`;

export async function setQuestionStatus(sql: Exec, userId: string, id: string, status: 'draft' | 'approved'): Promise<boolean> {
  return (await sql(`update questions q set status = $3 ${MINE} returning q.id`, [id, userId, status])).length > 0;
}

// Rejecting removes a draft. An answered question stays (as a draft): deleting it would take the learner's history with it.
export async function rejectDraft(sql: Exec, userId: string, id: string): Promise<boolean> {
  const rows = await sql(
    `delete from questions q using documents d where d.chapter_id = q.chapter_id and d.user_id = $2 and q.id = $1
       and q.source = 'generated' and q.status = 'draft' and not exists (select 1 from attempts a where a.question_id = q.id)
     returning q.id`,
    [id, userId],
  );
  return rows.length > 0;
}

export async function saveQuestion(sql: Exec, userId: string, id: string, input: unknown): Promise<boolean> {
  const [stored] = await sql(
    `select q.type, q.options from questions q join documents d on d.chapter_id = q.chapter_id
     where q.id = $1 and d.user_id = $2 and q.source = 'generated'`,
    [id, userId],
  );
  const edit = stored ? cleanQuestionEdit({ type: stored.type as string, options: stored.options as { id: string }[] | null }, input) : null;
  if (!edit) return false;
  const rows = await sql(
    `update questions q set prompt = $3, explanation = $4, difficulty = $5, options = $6::jsonb, correct_answer = $7 ${MINE} returning q.id`,
    [id, userId, edit.prompt, edit.explanation || null, edit.difficulty, edit.options && JSON.stringify(edit.options), edit.answer],
  );
  return rows.length > 0;
}
