// "Missed": a question whose most recent answer in a round was wrong. Getting it right later clears it.
// No due dates and no schedule. Attempts may come in any order; the newest one per question decides.
export type AttemptRow = { questionId: string; correct: boolean; at: Date };

// Missed question ids, the most recently missed first.
export function missedIds(attempts: AttemptRow[]): string[] {
  const latest = new Map<string, AttemptRow>();
  for (const a of [...attempts].sort((x, y) => x.at.getTime() - y.at.getTime())) latest.set(a.questionId, a);
  return [...latest.values()].filter(a => !a.correct).sort((x, y) => y.at.getTime() - x.at.getTime()).map(a => a.questionId);
}
