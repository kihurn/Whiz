import type { Status } from './progress.ts';

export type ChapterInput = string | { id: string; title?: string; unitTitle?: string | null };

export type Node =
  | { kind: 'stage'; chapterId: string }
  // `block` counts from 0. `title` is set when a test sits at the end of a named chapter unit.
  | { kind: 'test'; block: number; chapterIds: string[]; title?: string }
  | { kind: 'final'; chapterIds: string[] };

const itemId = (c: ChapterInput) => (typeof c === 'string' ? c : c.id);
const itemUnit = (c: ChapterInput) => (typeof c === 'string' ? null : (c.unitTitle?.trim() || null));

export type ConsecutiveGroup = { title: string; ids: string[] };

/** Groups consecutive stages that share the same non-empty unitTitle. */
export function groupConsecutiveChapters(chapters: ChapterInput[]): ConsecutiveGroup[] {
  const groups: ConsecutiveGroup[] = [];
  for (const ch of chapters) {
    const id = itemId(ch);
    const unit = itemUnit(ch);
    const prev = groups.at(-1);
    if (unit && prev?.title === unit) {
      prev.ids.push(id);
    } else {
      groups.push({ title: unit ?? (typeof ch === 'string' ? ch : (ch.title?.trim() || id)), ids: [id] });
    }
  }
  return groups;
}

/** 0-based index of a stage within its chapter group (0 when ungrouped or first in chapter). */
export function stageIndexInChapter(chapters: ChapterInput[], chapterId: string): number {
  const group = groupConsecutiveChapters(chapters).find(g => g.ids.includes(chapterId));
  return group ? Math.max(0, group.ids.indexOf(chapterId)) : 0;
}

export function blockSizes(n: number): number[] {
  if (n < 4) return [n];
  const blocks = Math.max(2, Math.ceil(n / 5));
  return Array.from({ length: blocks }, (_, index) => Math.floor(n / blocks) + (index < n % blocks ? 1 : 0));
}

function buildChapterGroupedPath(groups: ConsecutiveGroup[], totalChapters: number): Node[] {
  const nodes: Node[] = [];
  let block = 0;
  for (const g of groups) {
    for (const chapterId of g.ids) nodes.push({ kind: 'stage', chapterId });
    if (g.ids.length >= 2) nodes.push({ kind: 'test', block: block++, chapterIds: g.ids, title: g.title });
  }
  const singleChapterCoversAll = groups.length === 1 && groups[0].ids.length >= 2;
  if (totalChapters >= 2 && !singleChapterCoversAll) {
    nodes.push({ kind: 'final', chapterIds: groups.flatMap(g => g.ids) });
  }
  return nodes;
}

export function buildPath(chapters: ChapterInput[]): Node[] {
  const chapterIds = chapters.map(itemId);
  if (chapterIds.length === 0) return [];

  const groups = groupConsecutiveChapters(chapters);
  const hasChapterGrouping = chapters.some(c => Boolean(itemUnit(c))) && groups.some(g => g.ids.length >= 2);
  if (hasChapterGrouping) return buildChapterGroupedPath(groups, chapterIds.length);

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
export function coverage(chapters: ChapterInput[], kind: 'test' | 'final', block: number | null): string[] {
  const node = buildPath(chapters).find(n => kind === 'final' ? n.kind === 'final' : n.kind === 'test' && n.block === block);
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

// The stage that carries the "Next" bubble: start at Stage 1 if nothing is started yet,
// otherwise the latest open unstarted stage, then latest learning, refresh, or getting-there stage.
export function nextStage(chapterIds: string[], open: Set<string>, statuses: Record<string, Status>): string | null {
  const anyStarted = chapterIds.some(id => statuses[id] && statuses[id] !== 'not-started');
  const unstarted = anyStarted
    ? chapterIds.findLast(id => open.has(id) && statuses[id] === 'not-started')
    : chapterIds.find(id => open.has(id) && statuses[id] === 'not-started');
  const last = (wanted: Status) => chapterIds.findLast(id => open.has(id) && statuses[id] === wanted);
  return unstarted ?? last('learning') ?? last('refresh') ?? last('getting-there') ?? null;
}

export type ActivitySession = {
  kind: 'stage' | 'test' | 'final';
  chapterId: string | null;
  block: number | null;
  at: Date;
};

function pathNodeKey(n: Node): string {
  if (n.kind === 'stage') return n.chapterId;
  if (n.kind === 'final') return 'final';
  return `test-${n.block}`;
}

function activitySessionKey(s: ActivitySession): string | null {
  if (s.kind === 'stage') return s.chapterId;
  if (s.kind === 'final') return 'final';
  return s.block === null ? null : `test-${s.block}`;
}

// Key of the path node (stage id, `test-<block>`, or `final`) with the most recent activity.
export function recentActivityKey(
  nodes: Node[],
  progress: { chapterId: string; clears: Date[] }[],
  sessions: ActivitySession[] = [],
): string | null {
  const validKeys = new Set(nodes.map(pathNodeKey));
  for (const s of [...sessions].sort((a, b) => b.at.getTime() - a.at.getTime())) {
    const key = activitySessionKey(s);
    if (key && validKeys.has(key)) return key;
  }
  let latest: { key: string; at: number } | null = null;
  for (const row of progress) {
    if (!validKeys.has(row.chapterId)) continue;
    for (const d of row.clears) {
      const t = d.getTime();
      if (!latest || t > latest.at) latest = { key: row.chapterId, at: t };
    }
  }
  return latest?.key ?? null;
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
  chapters: ChapterInput[],
  mastered: number,
  sessions: PassedTest[],
  refresh = 0,
) {
  const chapterIds = chapters.map(itemId);
  const tests = buildPath(chapters).filter(node => node.kind !== 'stage');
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
