// The owner's small fixes to live generated and imported questions across the shared library.
// Removing one sets it to 'draft', which no learner query reads, so answer history stays. Pure: runs under node --test.
import type { Exec } from './jobs.ts';

export type OwnerQuestion = {
  id: string; type: string; prompt: string; options: { id: string; text: string }[] | null; answer: string;
  explanation: string; difficulty: 1 | 2 | 3;
  editable: boolean; // false: this kind can only be deleted
  sourceRef: { sectionId?: string; pageNumber?: number } | null;
};

// Kinds this editor has no fields for.
const FIXED = new Set(['structured', 'matching', 'cloze']);

function fixedAnswer(type: string, options: unknown, answer: string | null): string {
  const o = (options ?? {}) as { left?: { id: string; text: string }[]; right?: { id: string; text: string }[]; template?: string; blanks?: string[] };
  if (type === 'cloze') return (o.template ?? '').replace(/\{\{(\d+)\}\}/g, (_, i) => `[${o.blanks?.[Number(i)] ?? ''}]`);
  if (type !== 'matching') return answer ?? '';
  const text = (items: { id: string; text: string }[] | undefined, id: string) => items?.find(i => i.id === id)?.text ?? '';
  return (answer ?? '').split(',').map(pair => pair.split(':')).map(([l, r]) => `${text(o.left, l)}: ${text(o.right, r)}`).join('; ');
}

export async function listQuestions(sql: Exec, documentId: string): Promise<OwnerQuestion[]> {
  const rows = await sql(
    `select q.id, q.type, q.prompt, q.options, coalesce(q.model_answer, q.correct_answer) as answer, q.explanation, q.difficulty, q.source_ref
     from questions q join documents d on d.chapter_id = q.chapter_id
     where d.id = $1 and q.source in ('generated', 'imported') and q.status = 'approved'
     order by q.legacy_id`,
    [documentId],
  );
  return rows.map(r => ({
    id: r.id as string, type: r.type as string, prompt: r.prompt as string,
    options: Array.isArray(r.options) ? r.options as OwnerQuestion['options'] : null,
    answer: FIXED.has(r.type as string) ? fixedAnswer(r.type as string, r.options, r.answer as string | null) : (r.answer as string | null) ?? '',
    editable: !FIXED.has(r.type as string),
    explanation: (r.explanation as string | null) ?? '', difficulty: r.difficulty as 1 | 2 | 3,
    sourceRef: r.source_ref as OwnerQuestion['sourceRef'],
  }));
}

// The section a question sits under: by id, else by page. Null when neither resolves.
export function findSection<S extends { id: string; sourcePages: number[] }>(sections: S[], ref: OwnerQuestion['sourceRef']): S | null {
  return sections.find(s => s.id === ref?.sectionId) ?? sections.find(s => s.sourcePages.includes(ref?.pageNumber ?? -1)) ?? null;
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
  const ids = [...new Set(answer.split(','))].sort((a, b) => a.localeCompare(b));
  if (!ids.every(id => stored.options!.some(o => o.id === id)) || (stored.type !== 'multi' && ids.length !== 1)) return null;
  return { ...base, options: (options as { id: string; text: string }[]).map(o => ({ id: o.id, text: tidy(o.text) })), answer: ids.join(',') };
}

// Only generated or imported rows of a lecture stage.
const LECTURE_ROWS = `from documents d where d.chapter_id = q.chapter_id and q.id = $1 and q.source in ('generated', 'imported')`;

export async function hideQuestion(sql: Exec, id: string): Promise<boolean> {
  return (await sql(`update questions q set status = 'draft' ${LECTURE_ROWS} returning q.id`, [id])).length > 0;
}

export async function saveQuestion(sql: Exec, id: string, input: unknown): Promise<boolean> {
  const [stored] = await sql(
    `select q.type, q.options from questions q join documents d on d.chapter_id = q.chapter_id
     where q.id = $1 and q.source in ('generated', 'imported') and q.status = 'approved'`,
    [id],
  );
  const edit = stored && !FIXED.has(stored.type as string) ? cleanQuestionEdit({ type: stored.type as string, options: stored.options as { id: string }[] | null }, input) : null;
  if (!edit) return false;
  const rows = await sql(
    `update questions q set prompt = $2, explanation = $3, difficulty = $4, options = $5::jsonb, correct_answer = $6 ${LECTURE_ROWS} returning q.id`,
    [id, edit.prompt, edit.explanation || null, edit.difficulty, edit.options && JSON.stringify(edit.options), edit.answer],
  );
  return rows.length > 0;
}
