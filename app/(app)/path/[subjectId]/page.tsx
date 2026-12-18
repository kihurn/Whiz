import type { CSSProperties } from 'react';
import { notFound } from 'next/navigation';
import type { PlantLook } from '@/components/plant-motion';
import { ART, type Decor } from '@/lib/art';
import { isOwner, requireUser } from '@/lib/auth/server';
import { isUuid, loadPath } from '@/lib/db';
import { buildPath, groupConsecutiveChapters, nextStage, openStages, pathProgress, recentActivityKey, type Node } from '@/lib/path';
import { MASTER_CLEARS, stageStatus, type Status } from '@/lib/progress';
import { BackLink } from '@/components/back-link';
import { RememberSubject } from '@/components/remember-subject';
import { PathPills } from '@/components/path-pills';
import { Seed } from '@/components/notes-icons';
import { AddLectureCard } from '@/components/add-lecture-card';
import { PathEffects } from './path-effects';
import { PathTrail, type ChapterUnit, type DecorItem, type TrailRow } from './path-trail';

// Flat blossoms in the margins of a mastered row. "far" is the side away from the plant.
// [side, inset from that side, offset beyond the row edge, width, kind]
const BEDS: [side: 'far' | 'near', x: number, y: number, width: number, kind: Decor][][] = [
  [['far', 12, 40, 40, 'bouquet'], ['far', 62, 24, 22, 'daisy'], ['far', 90, 40, 18, 'sprig'], ['near', 30, 42, 28, 'blossom'], ['near', 68, 30, 32, 'pair'], ['near', 8, 22, 16, 'sprig']],
  [['far', 16, 40, 34, 'pair'], ['far', 62, 40, 28, 'blossom'], ['far', 8, 16, 14, 'sprig'], ['near', 22, 40, 40, 'bouquet'], ['near', 74, 24, 22, 'daisy'], ['near', 100, 42, 16, 'sprig']],
];

// Grass, a wildflower and pebbles in the free margins beside the stepping stones. [side, inset, from the top, width, kind]
const SCATTER: [side: 'left' | 'right', x: number, y: number, width: number, kind: Decor][][] = [
  [['left', 14, 14, 34, 'tuft'], ['right', 18, 26, 34, 'pebbles'], ['right', 66, 8, 28, 'sprig']],
  [['right', 12, 18, 34, 'tuft'], ['left', 20, 8, 36, 'pebbles'], ['left', 72, 26, 30, 'sprig']],
  [['left', 20, 22, 34, 'pebbles'], ['right', 22, 10, 36, 'tuft'], ['left', 76, 6, 26, 'sprig']],
];

type RawNodeView = TrailRow & { rawNode: Node };
type SubjectPathData = NonNullable<Awaited<ReturnType<typeof loadPath>>>;

function makeDecor(rowIdx: number, flip: boolean): { topBed: DecorItem[]; bottomBed: DecorItem[]; scatter: DecorItem[] } {
  return {
    topBed: BEDS[rowIdx % 2].map(([side, x, y, width, kind], k) => ({
      side: (side === 'near') !== flip ? 'left' : 'right',
      x,
      y,
      width,
      svg: ART.decor(kind, rowIdx + k),
    })),
    bottomBed: BEDS[(rowIdx + 1) % 2].map(([side, x, y, width, kind], k) => ({
      side: (side === 'near') !== flip ? 'left' : 'right',
      x,
      y,
      width,
      svg: ART.decor(kind, rowIdx + 1 + k),
    })),
    scatter: SCATTER[rowIdx % 3].map(([side, x, y, width, kind], k) => ({
      side,
      x,
      y,
      width,
      svg: ART.decor(kind, rowIdx + k),
    })),
  };
}

function testNodeName(node: Extract<Node, { kind: 'test' | 'final' }>, ids: string[]): string {
  if (node.kind === 'final') return 'Final: all stages';
  if (node.title) return `Test: ${node.title}`;
  return `Test: stages ${ids.indexOf(node.chapterIds[0]) + 1} to ${ids.indexOf(node.chapterIds.at(-1)!) + 1}`;
}

function resolveUnitState(groupIds: string[], current: string | null, masteredCount: number): ChapterUnit['state'] {
  if (current !== null && groupIds.includes(current)) return 'active';
  if (masteredCount === groupIds.length) return 'completed';
  return 'upcoming';
}

function buildNodeView(
  node: Node,
  context: {
    subjectId: string;
    ids: string[];
    titles: Map<string, string>;
    clears: Map<string, Date[]>;
    statuses: Record<string, Status>;
    open: Set<string>;
    current: string | null;
    passed: SubjectPathData['passed'];
    shadowed: boolean;
    trainArt: string;
  },
): RawNodeView {
  if (node.kind !== 'stage') {
    const passed = context.passed.some(
      s => s.kind === node.kind && s.covered.length === node.chapterIds.length && node.chapterIds.every(id => s.covered.includes(id)),
    );
    return {
      key: node.kind === 'final' ? 'final' : `test-${node.block}`,
      kind: node.kind,
      name: testNodeName(node, context.ids),
      note: passed ? 'Passed ✓ · Retake any time' : 'Milestone archway · Open any time',
      href: `/test?subject=${context.subjectId}&${node.kind === 'final' ? 'final=1' : `block=${node.block}`}`,
      art: node.kind === 'final' ? ART.final() : ART.test(),
      trainArt: context.trainArt,
      train: node.chapterIds,
      shadowed: context.shadowed,
      rawNode: node,
    };
  }

  const id = node.chapterId;
  const status = context.statuses[id];
  const count = context.clears.get(id)?.length ?? 0;
  const locked = !context.open.has(id);
  // Three clears on one day are still "Getting there", so never show a full ring for it.
  const shown = Math.min(count, MASTER_CLEARS - 1);
  const noteByStatus: Record<Status, string> = {
    'not-started': 'Not started',
    learning: `Learning · ${shown} of ${MASTER_CLEARS}`,
    'getting-there': `Getting there · ${count < MASTER_CLEARS ? `${shown} of ${MASTER_CLEARS}` : 'one more on another day'}`,
    mastered: 'Mastered',
    refresh: 'Ready for a light refresh',
  };
  const look: PlantLook = {
    id,
    state: status === 'not-started' ? 'stone' : status,
    tier: count - MASTER_CLEARS,
    clears: status === 'learning' || status === 'getting-there' ? shown : undefined,
  };
  return {
    key: id,
    kind: 'stage',
    name: context.titles.get(id)!,
    note: locked ? 'Locked' : noteByStatus[status],
    locked,
    current: id === context.current,
    status,
    shadowed: context.shadowed,
    href: `/quiz?chapter=${id}`,
    art: ART.stage(look.state, { ...look, next: id === context.current }),
    trainArt: context.trainArt,
    look,
    train: [id],
    rawNode: node,
  };
}

function buildChapterUnits(
  chapters: SubjectPathData['chapters'],
  nodeItems: RawNodeView[],
  statuses: Record<string, Status>,
  current: string | null,
  whizKey: string | undefined,
): ChapterUnit[] {
  const groups = groupConsecutiveChapters(chapters);
  const units: ChapterUnit[] = groups.map((group, gIdx) => {
    const groupSet = new Set(group.ids);
    const groupNodes = nodeItems.filter(item =>
      (item.rawNode.kind === 'stage' && groupSet.has(item.rawNode.chapterId))
      || (item.rawNode.kind === 'test'
        && item.rawNode.chapterIds.length === group.ids.length
        && item.rawNode.chapterIds.every(id => groupSet.has(id))),
    );
    const masteredCount = group.ids.filter(id => statuses[id] === 'mastered').length;
    const reversedNodes = [...groupNodes].reverse();
    const rows: TrailRow[] = reversedNodes.map((item, idx) => {
      const flip = (reversedNodes.length - 1 - idx) % 2 === 0;
      return {
        ...item,
        hasWhiz: item.key === whizKey,
        flip,
        ...makeDecor(idx, flip),
      };
    });

    return {
      key: `unit-${gIdx}-${group.ids[0]}`,
      title: group.title,
      stageCount: group.ids.length,
      masteredCount,
      state: resolveUnitState(group.ids, current, masteredCount),
      rows,
    };
  });

  // If no chapter holds `NEXT` (e.g. subject 100% mastered), expand the final unit cleanly.
  const lastUnit = units.at(-1);
  if (current === null && !units.some(u => u.state === 'active') && lastUnit) {
    lastUnit.state = 'active';
  }
  units.reverse();
  return units;
}

function PathHeader({
  subjectId,
  subjectName,
  mastered,
  totalStages,
  prog,
  owner,
}: Readonly<{
  subjectId: string;
  subjectName: string;
  mastered: number;
  totalStages: number;
  prog: ReturnType<typeof pathProgress>;
  owner: boolean;
}>) {
  const donePct = prog.steps ? (prog.done / prog.steps) * 100 : 0;
  const duePct = prog.steps ? (prog.refresh / prog.steps) * 100 : 0;

  return (
    <div className="head">
      <div className="card px-4 py-3">
        <div className="flex items-center gap-2.5">
          <BackLink href="/" label="Back to subjects" />
          <h1 className="min-w-0 flex-1 truncate text-[1.35rem] leading-[1.15]">{subjectName}</h1>
        </div>
        <p className="sub text-sm">{mastered} of {totalStages} stages mastered · {prog.testsPassed} of {prog.testTotal} tests passed</p>
        <progress
          className="progress"
          aria-label="Stages mastered and tests passed"
          max={Math.max(1, prog.steps)}
          value={prog.done}
          style={{ '--done-pct': `${donePct}%`, '--due-pct': `${duePct}%` } as CSSProperties}
        />
        <div className="mt-3"><PathPills subjectId={subjectId} owner={owner} /></div>
      </div>
    </div>
  );
}

export default async function PathPage({ params }: Readonly<{ params: Promise<{ subjectId: string }> }>) {
  const user = await requireUser();
  const { subjectId } = await params;
  const subject = isUuid(subjectId) ? await loadPath(user.id, subjectId) : null;
  if (!subject) notFound();

  const ids = subject.chapters.map(chapter => chapter.id);
  const titles = new Map(subject.chapters.map(chapter => [chapter.id, chapter.title]));
  const clears = new Map(subject.progress.map(row => [row.chapterId, row.clears]));
  const now = new Date();
  const statuses: Record<string, Status> = Object.fromEntries(
    ids.map(id => [id, stageStatus(clears.get(id) ?? [], now, subject.timeZone)]),
  );
  const open = openStages(subject);
  const current = nextStage(ids, open, statuses);
  const mastered = ids.filter(id => statuses[id] === 'mastered').length;

  const prog = pathProgress(subject.chapters, mastered, subject.passed, ids.filter(id => statuses[id] === 'refresh').length);
  const nodes: Node[] = ids.length ? buildPath(subject.chapters) : [];
  const recentKey = recentActivityKey(nodes, subject.progress, subject.recentSessions);
  // The lit part of the path reaches the current stage or the furthest one cleared.
  const reached = current === null
    ? nodes.length - 1
    : nodes.findLastIndex(node => node.kind === 'stage' && (node.chapterId === current || clears.get(node.chapterId)?.length));

  const trainArt = ART.train();
  const nodeItems = nodes.map((node, index) =>
    buildNodeView(node, {
      subjectId,
      ids,
      titles,
      clears,
      statuses,
      open,
      current,
      passed: subject.passed,
      shadowed: index > reached,
      trainArt,
    }),
  );
  const whizPlants = nodeItems.flatMap(item => (item.look ? [item.look] : []));
  const owner = isOwner(user.email);
  const hasChapterHierarchy = subject.chapters.some(c => Boolean(c.unitTitle?.trim()));

  if (hasChapterHierarchy && ids.length > 0) {
    const whizKey = recentKey ?? current ?? nodeItems[0]?.key;
    const units = buildChapterUnits(subject.chapters, nodeItems, statuses, current, whizKey);
    const rawFinal = nodeItems.find(item => item.kind === 'final');
    const finalRow: TrailRow | null = rawFinal
      ? { ...rawFinal, hasWhiz: rawFinal.key === whizKey, flip: false }
      : null;

    return (
      <main className="flex flex-1 flex-col">
        <PathHeader
          subjectId={subjectId}
          subjectName={subject.name}
          mastered={mastered}
          totalStages={ids.length}
          prog={prog}
          owner={owner}
        />
        <div className="pathbody">
          {ids.length >= 1 && ids.length <= 3 && <AddLectureCard subjectId={subjectId} />}
          <PathTrail
            userId={user.id}
            subjectId={subjectId}
            units={units}
            finalRow={finalRow}
            whizProp={current ? 'wand' : 'mug'}
            whizAt={whizKey}
            whizPlants={whizPlants}
          />
        </div>
        <RememberSubject id={subjectId} />
        <PathEffects />
      </main>
    );
  }

  // Legacy bottom-up trail for subjects whose stages have not been organized into chapters yet.
  const reversedItems = [...nodeItems].reverse();
  const whizKey = recentKey ?? current ?? reversedItems[0]?.key;
  const legacyRows: TrailRow[] = reversedItems.map((item, idx) => ({
    ...item,
    hasWhiz: item.key === whizKey,
    flip: idx % 2 === 1,
    ...makeDecor(idx, idx % 2 === 1),
  }));
  const aheadCount = legacyRows.filter(item => item.shadowed).length;
  const legacyAheadRows = legacyRows.slice(0, aheadCount);
  const legacyTrailRows = legacyRows.slice(aheadCount);

  return (
    <main className="flex flex-1 flex-col">
      <PathHeader
        subjectId={subjectId}
        subjectName={subject.name}
        mastered={mastered}
        totalStages={ids.length}
        prog={prog}
        owner={owner}
      />
      <div className="pathbody">
        {ids.length >= 1 && ids.length <= 3 && <AddLectureCard subjectId={subjectId} />}
        {ids.length > 0 ? (
          <PathTrail
            userId={user.id}
            subjectId={subjectId}
            legacyAheadRows={legacyAheadRows}
            legacyTrailRows={legacyTrailRows}
            whizProp={current ? 'wand' : 'mug'}
            whizAt={whizKey}
            whizPlants={whizPlants}
          />
        ) : (
          <div className="lec empty mx-4 mt-4 !w-auto">
            <Seed />
            <b className="font-[family-name:var(--font-display)] text-[1.05rem] font-extrabold">Your path is empty</b>
            <p className="sub mt-1 text-sm">Tap the green + below and choose Add study material to add notes and questions for your stages.</p>
          </div>
        )}
      </div>
      <RememberSubject id={subjectId} />
      <PathEffects />
    </main>
  );
}
