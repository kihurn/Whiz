// Plain JSON only, so a round survives a reload in localStorage.
export type Round = {
  sessionId: string;
  questionIds: string[];
  answers: { questionId: string; optionId: string; correct: boolean; ms: number }[];
  hearts: number | null; // null = test
};

export const PASS = 0.8;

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
