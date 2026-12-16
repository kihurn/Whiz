import { buildPath, type ChapterInput } from './path.ts';
import { PASS, type Round } from './round.ts';

export const TEST_SIZE = 20; // fewer when the covered topics have fewer
export const MILESTONE_TEST_SIZE = 8; // chapter milestone test (Test: [Chapter]) pulls 6–8 questions
export const FINAL_SIZE = 30;

// True when `which` names a chapter milestone test (`Test: [Chapter]`) rather than a legacy block test or final.
export function isMilestoneTest(chapters: ChapterInput[], which: number | 'final'): boolean {
  if (which === 'final') return false;
  const node = buildPath(chapters).find(n => n.kind === 'test' && n.block === which);
  return Boolean(node && node.kind === 'test' && node.title);
}

export function testMaxSize(chapters: ChapterInput[], which: number | 'final'): number {
  if (which === 'final') return FINAL_SIZE;
  return isMilestoneTest(chapters, which) ? MILESTONE_TEST_SIZE : TEST_SIZE;
}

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
