import type { Status } from './progress.ts';

export type Node =
  | { kind: 'stage'; chapterId: string }
  // `block` counts from 0.
  | { kind: 'test'; block: number; chapterIds: string[] }
  | { kind: 'final'; chapterIds: string[] };

export function blockSizes(n: number): number[] {
  if (n < 4) return [n];
  const blocks = Math.max(2, Math.ceil(n / 5));
  return Array.from({ length: blocks }, (_, index) => Math.floor(n / blocks) + (index < n % blocks ? 1 : 0));
}

export function buildPath(chapterIds: string[]): Node[] {
  let start = 0;
  const nodes = blockSizes(chapterIds.length).flatMap((size, block, sizes) => {
    const ids = chapterIds.slice(start, start += size);
    const stages: Node[] = ids.map(chapterId => ({ kind: 'stage', chapterId }));
    if (block < sizes.length - 1) stages.push({ kind: 'test', block, chapterIds: ids });
    return stages;
  });
  // With one stage a final would only repeat its quiz.
  return chapterIds.length < 2 ? nodes : [...nodes, { kind: 'final', chapterIds }];
}

// A finished test or final, with the stages it covered when it was taken.
export type PassedTest = { kind: 'test' | 'final'; covered: string[] };

const sameSet = (a: string[], b: string[]) => a.length === b.length && new Set(a).size === a.length && a.every(id => b.includes(id));

// The stages a test node covers (none if the path has no such node): the same rule the migration backfills with.
export function coverage(chapterIds: string[], kind: 'test' | 'final', block: number | null): string[] {
  const node = buildPath(chapterIds).find(n => kind === 'final' ? n.kind === 'final' : n.kind === 'test' && n.block === block);
  return node && node.kind !== 'stage' ? node.chapterIds : [];
}

export function unlocked(
  chapterIds: string[],
  clearCounts: Record<string, number>,
  passed: string[][],
  skipped: string[] = [],
): Set<string> {
  // By path order, not the order the ids were saved in.
  const afterPassed = passed.map(test => Math.max(...test.map(id => chapterIds.indexOf(id))) + 1);
  return new Set(chapterIds.filter((id, index) =>
    index === 0
    || clearCounts[id] > 0
    || clearCounts[chapterIds[index - 1]] > 0
    || afterPassed.includes(index)
    || passed.some(test => test.includes(id))
    || skipped.includes(id)));
}

// The chapters each pass covered when it was taken, for unlocked(). A pass opens what it covered, nothing newer.
export function passedTests(chapterIds: string[], sessions: PassedTest[]): string[][] {
  return sessions
    .map(session => session.covered.filter(id => chapterIds.includes(id)))
    .filter(covered => covered.length > 0);
}

// The stage that carries the "Next" bubble: new ground first, then a refresh, then a part-done stage.
export function nextStage(chapterIds: string[], open: Set<string>, statuses: Record<string, Status>): string | null {
  const first = (...wanted: Status[]) => chapterIds.find(id => open.has(id) && wanted.includes(statuses[id]));
  return first('not-started', 'learning') ?? first('refresh') ?? first('getting-there') ?? null;
}

// unlocked() from what loadPath returns: the same inputs the path page gives it.
export function openStages(path: {
  chapters: { id: string }[];
  progress: { chapterId: string; clears: Date[]; skipped: boolean }[];
  passed: PassedTest[];
}): Set<string> {
  const ids = path.chapters.map(chapter => chapter.id);
  return unlocked(
    ids,
    Object.fromEntries(path.progress.map(row => [row.chapterId, row.clears.length])),
    passedTests(ids, path.passed),
    path.progress.filter(row => row.skipped).map(row => row.chapterId),
  );
}

// Bar progress: mastered stages plus passed tests (the final counts as one test); refresh stages are not counted.
export function pathProgress(
  chapterIds: string[],
  mastered: number,
  sessions: PassedTest[],
  refresh = 0,
) {
  const tests = buildPath(chapterIds).filter(node => node.kind !== 'stage');
  // A pass counts only for the exact stages it covered: new or reshuffled blocks start pending.
  const testsPassed = tests.filter(node => sessions.some(s =>
    s.kind === node.kind && sameSet(s.covered, node.chapterIds))).length;
  return {
    testsPassed,
    testTotal: tests.length,
    done: mastered + testsPassed,
    // Stages that slipped back (not played for a while): shown amber after the green.
    refresh,
    steps: chapterIds.length + tests.length,
  };
}
