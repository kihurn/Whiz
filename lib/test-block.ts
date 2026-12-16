import { buildPath, type ChapterInput } from './path.ts';
import { PASS, type Round } from './round.ts';

export const TEST_SIZE = 20; // fewer when the covered topics have fewer
export const FINAL_SIZE = 30;

// The chapters a test covers: a block's, or all for the final. Null when no such test is on the path.
export function coveredChapters(chapters: ChapterInput[], which: number | 'final'): string[] | null {
  const node = buildPath(chapters).find(n => which === 'final' ? n.kind === 'final' : n.kind === 'test' && n.block === which);
  return node && node.kind !== 'stage' && node.chapterIds.length ? node.chapterIds : null;
}

// Per topic, in the order given, for the topics the round drew from. Solid means the same bar as a pass.
export function topicVerdicts(chapterIds: string[], answers: Round['answers'], chapterOf: Map<string, string>) {
  return chapterIds.flatMap(chapterId => {
    const own = answers.filter(a => chapterOf.get(a.questionId) === chapterId);
    const right = own.filter(a => a.correct).length;
    return own.length ? [{ chapterId, right, total: own.length, solid: right / own.length >= PASS }] : [];
  });
}

// For people who hide their scores.
export function scoreLabel(score: number): string {
  return score >= PASS ? 'Solid' : score >= 0.5 ? 'Coming along' : 'Worth another look';
}
