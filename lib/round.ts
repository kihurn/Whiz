import type { Status } from './progress.ts';

// Plain JSON only, so a round survives a reload in localStorage.
export type Round = {
  sessionId: string;
  questionIds: string[];
  answers: { questionId: string; optionId: string; correct: boolean; ms: number }[];
  hearts: number | null; // null = test
};

export type QuestionKind = 'mcq' | 'scenario' | 'multi' | 'structured' | 'matching' | 'cloze';

export type QuizQuestion = {
  id: string;
  type?: QuestionKind;
  prompt: string;
  options: { id: string; text: string }[];
  correct: string;
  explanation: string | null;
  multi?: boolean; // select all that apply: `correct` is the right ids joined by commas
  difficulty?: 1 | 2 | 3;
  source?: { sectionId: string; pageNumber: number } | null;
  marks?: number;
  modelAnswer?: string;
  keyPoints?: string[];
  leftItems?: { id: string; text: string }[];
  rightItems?: { id: string; text: string }[];
  template?: string;
  blanks?: string[];
  distractors?: string[];
  bank?: { id: string; text: string }[];
};

export type RegradeQuestion =
  | { type?: 'mcq' | 'scenario' | 'multi'; correct: string; options: string[]; multi?: boolean }
  | { type: 'structured'; keyPoints: string[] }
  | { type: 'matching'; leftIds: string[]; rightIds: string[]; correct: string }
  | { type: 'cloze'; blanks: string[]; allowedWords: string[] };

export const PASS = 0.8;
export const STAGE_SIZE = 10; // fewer when the topic has fewer
export const STAGE_HEARTS = 3;
export const STRUCTURED_PASS_RATIO = 0.6;
const MAX_ITEM_MS = 3_600_000; // attempts.time_taken_ms is an int

const count = (round: Round, correct: boolean) => round.answers.filter(a => a.correct === correct).length;

export function newRound(sessionId: string, questionIds: string[], hearts: number | null): Round {
  // An empty round would read as cleared and perfect.
  if (questionIds.length === 0) throw new Error('a round needs at least one question');
  return { sessionId, questionIds: [...questionIds], answers: [], hearts };
}

export function heartsLeft(round: Round): number | null {
  return round.hearts === null ? null : Math.max(0, round.hearts - count(round, false));
}

export function outcome(round: Round): 'playing' | 'cleared' | 'ended' | 'done' {
  if (heartsLeft(round) === 0) return 'ended';
  if (round.answers.length < round.questionIds.length) return 'playing';
  if (round.hearts === null) return 'done';
  return count(round, true) > 0 ? 'cleared' : 'ended'; // a stage with fewer questions than hearts must not clear on wrong answers alone
}

export function answer(round: Round, a: Round['answers'][number]): Round {
  if (outcome(round) !== 'playing' || !round.questionIds.includes(a.questionId) || round.answers.some(x => x.questionId === a.questionId)) return round;
  return { ...round, answers: [...round.answers, a] };
}

export function isPerfect(round: Round): boolean {
  return count(round, true) === round.questionIds.length;
}

export function testScore(round: Round): number {
  return count(round, true) / round.questionIds.length;
}

// How many answers in a row are right, counting back from the latest.
export function streak(round: Round): number {
  const lastWrong = round.answers.findLastIndex(a => !a.correct);
  return round.answers.length - 1 - lastWrong;
}

// How a pick of several options is stored and compared: the ids in order, joined by commas.
export const pickId = (ids: string[]) => [...ids].sort((a, b) => a.localeCompare(b)).join(',');

// The text of the right answer, or of each right answer of a select-all question.
export function answerText(options: { id: string; text: string }[], correct: string, multi = false): string {
  const ids = multi ? correct.split(',') : [correct];
  return options.filter(o => ids.includes(o.id)).map(o => o.text).join('; ');
}

export function formatQuestionAnswer(q: QuizQuestion): string {
  if (q.type === 'structured') {
    return q.modelAnswer ?? q.keyPoints?.join('; ') ?? q.correct;
  }
  if (q.type === 'matching' && q.leftItems && q.rightItems) {
    const rightById = new Map(q.rightItems.map(r => [r.id, r.text]));
    const leftById = new Map(q.leftItems.map(l => [l.id, l.text]));
    return q.correct
      .split(',')
      .map(pair => {
        const [lid, rid] = pair.split(':');
        return `${leftById.get(lid) ?? lid} → ${rightById.get(rid) ?? rid}`;
      })
      .join('; ');
  }
  if (q.type === 'cloze') {
    const blanks = q.blanks ?? [];
    if (q.template) {
      return q.template.replace(/\{\{(\d+)\}\}/g, (_, i) => blanks[Number(i)] ?? '___');
    }
    return blanks.join(', ');
  }
  return answerText(q.options, q.correct, q.multi || q.type === 'multi');
}

export function toRegradeEntry(q: QuizQuestion): RegradeQuestion {
  if (q.type === 'structured') {
    return { type: 'structured', keyPoints: q.keyPoints ?? [] };
  }
  if (q.type === 'matching') {
    return {
      type: 'matching',
      leftIds: (q.leftItems ?? []).map(l => l.id),
      rightIds: (q.rightItems ?? []).map(r => r.id),
      correct: q.correct,
    };
  }
  if (q.type === 'cloze') {
    const blanks = q.blanks ?? [];
    return {
      type: 'cloze',
      blanks,
      allowedWords: [...blanks, ...(q.distractors ?? [])],
    };
  }
  return { correct: q.correct, options: q.options.map(o => o.id), multi: q.multi || q.type === 'multi' };
}

function canonicalMatchingPairs(value: string): string {
  return value
    .split(',')
    .map(p => p.trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b))
    .join(',');
}

const DEFAULT_REGRADE_RULES: { max: number; hearts: number | null } = { max: STAGE_SIZE, hearts: STAGE_HEARTS };

function gradeStructuredPick(
  questionId: string,
  optionId: unknown,
  ms: number,
  keyPoints: string[],
): Round['answers'][number] | null {
  if (typeof optionId !== 'string' || optionId.length > 5000) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(optionId);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const { text, checked } = parsed as { text?: unknown; checked?: unknown };
  if (!Array.isArray(checked) || new Set(checked).size !== checked.length) return null;
  if (!checked.every(idx => Number.isInteger(idx) && (idx as number) >= 0 && (idx as number) < keyPoints.length)) {
    return null;
  }
  const sortedChecked = [...(checked as number[])].sort((a, b) => a - b);
  const isRight = keyPoints.length > 0 && sortedChecked.length / keyPoints.length >= STRUCTURED_PASS_RATIO;
  return {
    questionId,
    optionId: JSON.stringify({ text: typeof text === 'string' ? text.slice(0, 2000) : '', checked: sortedChecked }),
    correct: isRight,
    ms,
  };
}

function gradeMatchingPick(
  questionId: string,
  optionId: unknown,
  ms: number,
  question: Extract<RegradeQuestion, { type: 'matching' }>,
): Round['answers'][number] | null {
  if (typeof optionId !== 'string' || optionId.length > 2000) return null;
  const rawPairs = optionId.split(',').map(s => s.trim()).filter(Boolean);
  if (rawPairs.length !== question.leftIds.length) return null;
  const usedLeft = new Set<string>();
  const usedRight = new Set<string>();
  for (const pair of rawPairs) {
    const parts = pair.split(':');
    if (parts.length !== 2) return null;
    const [lid, rid] = parts;
    if (!question.leftIds.includes(lid) || !question.rightIds.includes(rid) || usedLeft.has(lid) || usedRight.has(rid)) {
      return null;
    }
    usedLeft.add(lid);
    usedRight.add(rid);
  }
  const canonical = canonicalMatchingPairs(optionId);
  return {
    questionId,
    optionId: canonical,
    correct: canonical === canonicalMatchingPairs(question.correct),
    ms,
  };
}

function gradeClozePick(
  questionId: string,
  optionId: unknown,
  ms: number,
  question: Extract<RegradeQuestion, { type: 'cloze' }>,
): Round['answers'][number] | null {
  if (typeof optionId !== 'string' || optionId.length > 4000) return null;
  let filled: unknown;
  try {
    filled = JSON.parse(optionId);
  } catch {
    return null;
  }
  if (!Array.isArray(filled) || filled.length !== question.blanks.length || !filled.every(w => typeof w === 'string')) {
    return null;
  }
  const remaining = new Map<string, number>();
  for (const word of question.allowedWords) {
    const key = word.trim().toLowerCase();
    remaining.set(key, (remaining.get(key) ?? 0) + 1);
  }
  for (const w of filled as string[]) {
    const key = w.trim().toLowerCase();
    const avail = remaining.get(key) ?? 0;
    if (avail <= 0) return null;
    remaining.set(key, avail - 1);
  }
  const isRight = (filled as string[]).every((w, idx) => w.trim().toLowerCase() === question.blanks[idx].trim().toLowerCase());
  return {
    questionId,
    optionId: JSON.stringify(filled),
    correct: isRight,
    ms,
  };
}

function gradeChoicePick(
  questionId: string,
  optionId: unknown,
  ms: number,
  question: Extract<RegradeQuestion, { type?: 'mcq' | 'scenario' | 'multi' }>,
): Round['answers'][number] | null {
  if (typeof optionId !== 'string') return null;
  const ids = question.multi ? optionId.split(',') : [optionId];
  if (new Set(ids).size !== ids.length || !ids.every(id => question.options.includes(id))) return null;
  const picked = pickId(ids);
  return { questionId, optionId: picked, correct: picked === question.correct, ms };
}

function gradePick(
  questionId: string,
  optionId: unknown,
  boundedMs: number,
  question: RegradeQuestion,
): Round['answers'][number] | null {
  if (question.type === 'structured') return gradeStructuredPick(questionId, optionId, boundedMs, question.keyPoints);
  if (question.type === 'matching') return gradeMatchingPick(questionId, optionId, boundedMs, question);
  if (question.type === 'cloze') return gradeClozePick(questionId, optionId, boundedMs, question);
  return gradeChoicePick(questionId, optionId, boundedMs, question);
}

// The server's own reading of a finished stage round. `pool` is the chapter's questions as the
// database has them now. Null when the client's claim does not add up, so it must not be saved.
export function regrade(
  sessionId: string,
  questionIds: unknown,
  picks: unknown,
  pool: Map<string, RegradeQuestion>,
  // A test has no hearts and draws up to its own size.
  rules: { max: number; hearts: number | null } = DEFAULT_REGRADE_RULES,
): { attempts: Round['answers']; cleared: boolean; score: number } | null {
  const size = Math.min(rules.max, pool.size);
  // shortcut: a round dealt before a re-seed changed the size of a topic under 10 questions is dropped.
  if (size === 0 || !Array.isArray(questionIds) || questionIds.length !== size
    || new Set(questionIds).size !== size || !questionIds.every(id => pool.has(id))
    || !Array.isArray(picks) || picks.length > size) return null;

  let round = newRound(sessionId, questionIds, rules.hearts);
  for (const pick of picks) {
    const { questionId, optionId, ms } = pick ?? {};
    const question = pool.get(questionId);
    if (!question || !Number.isFinite(ms)) return null;
    const graded = gradePick(questionId, optionId, Math.min(MAX_ITEM_MS, Math.max(0, ms)), question);
    if (!graded) return null;
    round = answer(round, graded);
  }
  const end = outcome(round);
  return end === 'playing' ? null : { attempts: round.answers, cleared: end === 'cleared', score: testScore(round) };
}

// When a round was finished, from the player's clock: never before it started or in the future.
// Rounds queued before this was sent have none and count as finished now.
export function playedAt(startedAt: number, finishedAt: unknown, now = Date.now()): { startedAt: Date; finishedAt: Date } {
  const start = Math.min(Math.max(0, startedAt), now);
  const end = typeof finishedAt === 'number' && Number.isFinite(finishedAt) ? Math.min(Math.max(start, finishedAt), now) : now;
  return { startedAt: new Date(start), finishedAt: new Date(end) };
}

// The label of a finished stage round. `before` and `after` are the stage status around the save.
// `unsaved`: the server refused the round, so nothing may read as a success.
// `hideScores`: no count of right answers in the title.
export function resultCue(round: Round, before: Status, after: Status, unsaved = false, hideScores = false) {
  if (outcome(round) === 'ended') return { kind: 'ended', title: 'Let\u2019s try a fresh set' } as const;
  if (unsaved) return { kind: 'unsaved', title: 'Round not saved' } as const;
  if (after === 'mastered' && before === 'refresh') return { kind: 'revived', title: 'Fresh and blooming' } as const;
  if (after === 'mastered' && before !== 'mastered') return { kind: 'mastered', title: 'You\u2019ve got this chapter' } as const;
  if (isPerfect(round)) return { kind: 'all', title: hideScores ? 'Every one right' : `All ${round.questionIds.length} right` } as const;
  return { kind: 'cleared', title: 'Round cleared' } as const;
}
