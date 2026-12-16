import type { Status } from './progress.ts';

// Plain JSON only, so a round survives a reload in localStorage.
export type Round = {
  sessionId: string;
  questionIds: string[];
  answers: { questionId: string; optionId: string; correct: boolean; ms: number }[];
  hearts: number | null; // null = test
};

export const PASS = 0.8;
export const STAGE_SIZE = 10; // fewer when the topic has fewer
export const STAGE_HEARTS = 3;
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
  return round.hearts === null ? 'done' : 'cleared';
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
export const pickId = (ids: string[]) => [...ids].sort().join(',');

// The text of the right answer, or of each right answer of a select-all question.
export function answerText(options: { id: string; text: string }[], correct: string, multi = false): string {
  const ids = multi ? correct.split(',') : [correct];
  return options.filter(o => ids.includes(o.id)).map(o => o.text).join('; ');
}

// The server's own reading of a finished stage round. `pool` is the chapter's questions as the
// database has them now. Null when the client's claim does not add up, so it must not be saved.
export function regrade(
  sessionId: string,
  questionIds: unknown,
  picks: unknown,
  pool: Map<string, { correct: string; options: string[]; multi?: boolean }>,
  // A test has no hearts and draws up to its own size.
  rules: { max: number; hearts: number | null } = { max: STAGE_SIZE, hearts: STAGE_HEARTS },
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
    const ids: string[] = question.multi && typeof optionId === 'string' ? optionId.split(',') : [optionId];
    if (new Set(ids).size !== ids.length || !ids.every(id => question.options.includes(id))) return null;
    const picked = pickId(ids);
    round = answer(round, {
      questionId, optionId: picked, correct: picked === question.correct,
      ms: Math.min(MAX_ITEM_MS, Math.max(0, ms)),
    });
  }
  const end = outcome(round);
  return end === 'playing' ? null : { attempts: round.answers, cleared: end === 'cleared', score: testScore(round) };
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
