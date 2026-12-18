// Questions and flashcards written by the local model from the note sections. They are live at once.
// The model proposes; the checks here decide. Pure of Next.js: runs under node --test.
import { chat, CoreError, type ChatRequest, type Schema } from './core-client.ts';
import type { Exec, Handler } from './jobs.ts';
import { RETRY_WINDOW_MS, unsupported, type Body } from './notes-gen.ts';

const MAX_TOKENS = 3500;

export const DIFFICULTY = { easy: 1, medium: 2, hard: 3 } as const;
export type RawQuestion = {
  type: 'mcq' | 'multi' | 'scenario'; difficulty: keyof typeof DIFFICULTY;
  stem: string; options: string[]; correct: number[]; explanation: string;
};
export type RawCard = { front: string; back: string };
export type Section = { id: string; heading: string; body: Partial<Body>; sourcePages: number[] };

export function sectionText({ heading, body }: Pick<Section, 'heading' | 'body'>): string {
  return [
    heading,
    ...(body.paragraphs ?? []),
    ...(body.bullets ?? []),
    ...(body.keyTerms ?? []).map(k => `${k.term}: ${k.definition}`),
    ...(body.tables ?? []).flatMap(t => [t.headers, ...t.rows].map(r => r.join(' | '))),
  ].join('\n');
}

const STOP = new Set(('about after also answer because been before being best between both called correct could does during each example following from have into '
  + 'less like likely main more most other should some statement such term than that their them then there these they this those true what when where which while will with would').split(' '));
const words = (s: string) => new Set((s.toLowerCase().match(/\p{L}{4,}/gu) ?? []).filter(w => !STOP.has(w)).map(w => w.replace(/s$/, '')));
const ABSOLUTE = /\b(always|never|only)\b/i;

// What code can see of grammatical shape: capital, full stop, number, and the word an option opens with.
const shape = (s: string) => [
  /^\p{Lu}/u.test(s), /\.$/.test(s), /^\d/.test(s), /^(to|by|because|it|a|an|the)\b/i.exec(s)?.[1].toLowerCase().replace(/^(an|the)$/, 'a') ?? '',
].join();

// The notes' number and named-term check. A short answer is read as if inside a sentence, so its first word counts too.
const missing = (lines: string[], source: string) => unsupported({
  heading: '', bullets: [], keyTerms: [], tables: [],
  paragraphs: lines.map(s => (s.split(/\s+/).length <= 3 ? `is ${s}` : s)),
}, source);

function checkOptionQuality(q: RawQuestion, options: string[], right: number[], source: string): string[] {
  const reasons: string[] = [];
  const mean = options.reduce((n, o) => n + o.length, 0) / 4;
  if (options.some(o => Math.abs(o.length - mean) > mean * 0.15)) reasons.push('Options differ in length by more than 15% of their average.');
  if (new Set(options.map(shape)).size !== 1) reasons.push('Options do not share the same grammatical shape.');
  const correct = right.map(i => options[i]);
  const wrong = options.filter((_, i) => !right.includes(i));
  if (wrong.some(o => ABSOLUTE.test(o)) && !correct.some(o => ABSOLUTE.test(o))) reasons.push('Only a wrong option uses always, never or only.');
  const inRight = words(correct.join(' '));
  const inWrong = words(wrong.join(' '));
  const clue = [...words(q.stem)].filter(w => inRight.has(w) && !inWrong.has(w));
  if (clue.length) reasons.push(`A word of the question appears only in the correct option: ${clue.join(', ')}`);
  const unknown = missing([...correct, q.explanation], source);
  if (unknown.length) reasons.push(`Not found in the notes section: ${unknown.slice(0, 8).join(', ')}`);
  if (/\b(?:front|rest)\s+part\s+of\s+the\s+tube\b/i.test(q.stem) || (/\bthe\s+tube\b/i.test(q.stem) && !/\bneural\s+tube\b/i.test(q.stem))) {
    reasons.push('Question stem uses ambiguous "the tube" instead of naming the exact structure (e.g., neural tube).');
  }
  return reasons;
}

// Every reason a question is not good enough; an empty list passes it.
export function checkQuestion(q: RawQuestion, source: string): string[] {
  const reasons: string[] = [];
  const options = q.options.map(o => o.trim());
  if (!q.stem.trim() || !q.explanation.trim()) reasons.push('The question or its explanation is empty.');
  if (!(q.difficulty in DIFFICULTY)) reasons.push('No difficulty tag.');
  if (options.length !== 4 || options.some(o => !o) || new Set(options.map(o => o.toLowerCase())).size !== 4) {
    return [...reasons, 'Needs 4 different options.'];
  }
  const right = q.correct;
  const wanted = q.type === 'multi' ? right.length >= 2 && right.length <= 3 : right.length === 1;
  if (!wanted || new Set(right).size !== right.length || !right.every(i => Number.isInteger(i) && i >= 0 && i < 4)) {
    return [...reasons, q.type === 'multi' ? 'Needs 2 or 3 correct indices from 0 to 3.' : 'Needs exactly one correct index from 0 to 3.'];
  }
  return [...reasons, ...checkOptionQuality(q, options, right, source)];
}

export function checkCard(c: RawCard, source: string): string[] {
  const front = c.front.trim();
  const back = c.back.trim();
  if (!front || !back || front.toLowerCase() === back.toLowerCase()) return ['A card needs a front and a different back.'];
  if (back.length > 300) return ['The answer is too long for a card.'];
  const unknown = missing([back], source);
  return unknown.length ? [`Not found in the notes section: ${unknown.slice(0, 8).join(', ')}`] : [];
}

const SYSTEM = `You write tough, fair exam questions and flashcards from one section of study notes.
Rules:
- Use only what the section says. Add no facts, names or numbers of your own.
- Make every question stem 100% self-contained without looking at the notes: explicitly name the exact anatomical structure, cell type, molecule, or process (for example, write "the neural tube", never vague shorthand like "the tube", "the structure", or "the process").
- Every question has exactly 4 options. All 4 are about the same length (within 15%) and the same grammatical shape: same opening, same punctuation.
- Every wrong option is a realistic misconception that uses terminology of the same topic. No silly or obviously wrong options.
- Never repeat a word of the question in the correct option unless a wrong option uses it too.
- Do not use "always", "never" or "only" in a wrong option unless the correct option uses it. No "all of the above".
- type "mcq": one correct option. type "scenario": a short new situation that applies the section, one correct option. type "multi": select all that apply, 2 or 3 correct options.
- correct lists the positions of the correct options, counted from 0.
- difficulty "easy": definition or recognition. "medium": a two-step mechanism or a comparison. "hard": application, scenario or select all.
- explanation: one or two sentences saying why, in the words of the section.
- Flashcards: one short, self-contained question on the front, a short answer on the back.`;

const object = (properties: Record<string, Schema>): Schema => ({ type: 'object', properties, required: Object.keys(properties) });
const str: Schema = { type: 'string' };
const question = object({
  type: { type: 'string', enum: ['mcq', 'multi', 'scenario'] },
  difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
  stem: str, options: { type: 'array', items: str, maxItems: 6 },
  correct: { type: 'array', items: { type: 'integer' }, maxItems: 4 }, explanation: str,
});
const schema = object({
  questions: { type: 'array', items: question, maxItems: 8 },
  flashcards: { type: 'array', items: object({ front: str, back: str }), maxItems: 6 },
});

type Answer = { questions: RawQuestion[]; flashcards: RawCard[] };
export type Rejected = { item: RawQuestion | RawCard; reasons: string[] };

export function questionsRequest(section: Pick<Section, 'heading' | 'body'>, rejected: Rejected[] = []): ChatRequest {
  const task = rejected.length
    ? `These items were rejected. Write one better replacement for each, following every rule. Return only the replacements.\n${JSON.stringify(rejected)}`
    : 'Write 6 questions (2 easy, 2 medium, 2 hard) and 4 flashcards. Write fewer if the section is too small for that.';
  return {
    messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: `Section:\n${sectionText(section)}\n\n${task}` }],
    schema,
    temperature: 0.4,
    maxTokens: MAX_TOKENS,
  };
}

const isCard = (item: RawQuestion | RawCard): item is RawCard => 'front' in item;
const stemOf = (item: RawQuestion | RawCard) => (isCard(item) ? item.front : item.stem).trim().toLowerCase();

// Splits an answer into items that pass and items that do not; a repeated question counts as not passing.
export function sortItems(answer: Answer, source: string, seen = new Set<string>()) {
  const good: (RawQuestion | RawCard)[] = [];
  const bad: Rejected[] = [];
  for (const item of [...answer.questions, ...answer.flashcards]) {
    const reasons = isCard(item) ? checkCard(item, source) : checkQuestion(item, source);
    const key = `${isCard(item) ? 'card' : 'question'}:${stemOf(item)}`;
    if (!reasons.length && seen.has(key)) reasons.push('Repeats another item.');
    if (reasons.length) bad.push({ item, reasons });
    else { good.push(item); seen.add(key); }
  }
  return { good, bad };
}

// The row a passing item becomes. Option ids are given here; a multi answer is its ids in order, joined by commas.
export function toRow(item: RawQuestion | RawCard, section: Pick<Section, 'id' | 'sourcePages'>) {
  const sourceRef = { sectionId: section.id, pageNumber: section.sourcePages[0] };
  if (isCard(item)) {
    return { type: 'flashcard', prompt: item.front.trim(), options: null, correctAnswer: item.back.trim(), explanation: null, difficulty: 2, sourceRef };
  }
  const options = item.options.map((text, i) => ({ id: 'abcd'[i], text: text.trim() }));
  return {
    type: item.type, prompt: item.stem.trim(), options,
    correctAnswer: item.correct.map(i => options[i].id).sort((a, b) => a.localeCompare(b)).join(','),
    explanation: item.explanation.trim(), difficulty: DIFFICULTY[item.difficulty], sourceRef,
  };
}

// The 'questions' job handler: one approved section per batch. Passing items are saved with the batch
// (saveBatch); what was dropped, and why, stays in the batch result.
export function questionsHandler(sql: Exec, send: typeof chat = chat): Handler {
  return async (job, batchNumber) => {
    const id = (job.params.sections as string[])[batchNumber - 1];
    const [row] = await sql(
      `select s.id, s.heading, s.body, s.source_pages from note_sections s
       where s.id = $1 and s.document_id = $2`,
      [id, job.documentId],
    );
    if (!row) return { questions: [], dropped: [] }; // the notes were written again since the job started
    const section: Section = { id: row.id as string, heading: row.heading as string, body: row.body as Partial<Body>, sourcePages: row.source_pages as number[] };
    const source = sectionText(section);
    const started = Date.now();
    const seen = new Set<string>();
    const first = sortItems(await send<Answer>(questionsRequest(section)), source, seen);
    let { good } = first;
    let dropped = first.bad;
    if (dropped.length && Date.now() - started < RETRY_WINDOW_MS) {
      try {
        const again = sortItems(await send<Answer>(questionsRequest(section, dropped)), source, seen);
        good = [...good, ...again.good.slice(0, dropped.length)];
        dropped = [...again.bad, ...dropped.slice(again.good.length + again.bad.length)];
      } catch (e) {
        if (!(e instanceof CoreError && e.code === 'bad_output')) throw e; // keep what already passed
      }
    }
    return { questions: good.map(item => toRow(item, section)), dropped };
  };
}

// The sections a new job works through, fixed at its start. Empty when the lecture has no stage.
export async function planQuestions(sql: Exec, documentId: string): Promise<string[]> {
  const rows = await sql(
    `select s.id from note_sections s join documents d on d.id = s.document_id
     where d.id = $1 and d.chapter_id is not null
     order by s.batch_number, s.position`,
    [documentId],
  );
  return rows.map(r => r.id as string);
}
