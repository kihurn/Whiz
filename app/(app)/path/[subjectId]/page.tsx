import Link from 'next/link';
import type { CSSProperties } from 'react';
import { notFound } from 'next/navigation';
import type { PlantLook } from '@/components/plant-motion';
import { WhizOnPath } from '@/components/whiz-on-path';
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
import { LockedStage } from './locked-stage';
import { PathEffects } from './path-effects';
import { PathTrail, type ChapterUnit, type TrailRow } from './path-trail';

// Flat blossoms in the margins of a mastered row. "far" is the side away from the plant.
// [side, inset from that side, offset beyond the row edge, width, kind]
const BEDS: [side: 'far' | 'near', x: number, y: number, width: number, kind: Decor][][] = [
  [['far', 12, 40, 40, 'bouquet'], ['far', 62, 24, 22, 'daisy'], ['far', 90, 40, 18, 'sprig'], ['near', 30, 42, 28, 'blossom'], ['near', 68, 30, 32, 'pair'], ['near', 8, 22, 16, 'sprig']],
  [['far', 16, 40, 34, 'pair'], ['far', 62, 40, 28, 'blossom'], ['far', 8, 16, 14, 'sprig'], ['near', 22, 40, 40, 'bouquet'], ['near', 74, 24, 22, 'daisy'], ['near', 100, 42, 16, 'sprig']],
];

function Art({ svg }: { svg: string }) {
  return <span className="block" dangerouslySetInnerHTML={{ __html: svg }} />;
}

// Grass, a wildflower and pebbles in the free margins beside the stepping stones. [side, inset, from the top, width, kind]
const SCATTER: [side: 'left' | 'right', x: number, y: number, width: number, kind: Decor][][] = [
  [['left', 14, 14, 34, 'tuft'], ['right', 18, 26, 34, 'pebbles'], ['right', 66, 8, 28, 'sprig']],
  [['right', 12, 18, 34, 'tuft'], ['left', 20, 8, 36, 'pebbles'], ['left', 72, 26, 30, 'sprig']],
  [['left', 20, 22, 34, 'pebbles'], ['right', 22, 10, 36, 'tuft'], ['left', 76, 6, 26, 'sprig']],
];

function Scatter({ index }: { index: number }) {
  return SCATTER[index % 3].map(([side, x, y, width, kind], k) => (
    <span key={k} className="decor" style={{ width, [side]: `${x}px`, top: y } as CSSProperties}
      dangerouslySetInnerHTML={{ __html: ART.decor(kind, index + k) }} />
  ));
}

function Bed({ index, flip, edge }: { index: number; flip: boolean; edge: 'top' | 'bottom' }) {
  return BEDS[index % 2].map(([side, x, y, width, kind], k) => (
    <span
      key={`${edge}-${k}`}
      className="decor"
      style={{ width, [(side === 'near') !== flip ? 'left' : 'right']: x, [edge]: -y }}
      dangerouslySetInnerHTML={{ __html: ART.decor(kind, index + k) }}
    />
  ));
}

export default async function PathPage({ params }: { params: Promise<{ subjectId: string }> }) {
  const user = await requireUser();
  const { subjectId } = await params;
  const subject = isUuid(subjectId) ? await loadPath(user.id, subjectId) : null;
  if (!subject) notFound();

  const ids = subject.chapters.map(chapter => chapter.id);
  const titles = new Map(subject.chapters.map(chapter => [chapter.id, chapter.title]));
  const clears = new Map(subject.progress.map(row => [row.chapterId, row.clears]));
  const now = new Date();
  const statuses: Record<string, Status> = Object.fromEntries(
    ids.map(id => [id, stageStatus(clears.get(id) ?? [], now, subject.timeZone)]));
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

  const view = (node: Node) => {
    if (node.kind !== 'stage') {
      const name = node.kind === 'final'
        ? 'Final: all stages'
        : node.title
          ? `Test: ${node.title}`
          : `Test: stages ${ids.indexOf(node.chapterIds[0]) + 1} to ${ids.indexOf(node.chapterIds.at(-1)!) + 1}`;
      const passed = subject.passed.some(
        s => s.kind === node.kind && s.covered.length === node.chapterIds.length && node.chapterIds.every(id => s.covered.includes(id)),
      );
      return {
        key: node.kind === 'final' ? 'final' : `test-${node.block}`,
        kind: node.kind,
        name,
        note: passed ? 'Passed ✓ · Retake any time' : 'Milestone archway · Open any time',
        href: `/test?subject=${subjectId}&${node.kind === 'final' ? 'final=1' : `block=${node.block}`}`,
        art: node.kind === 'final' ? ART.final() : ART.test(),
        train: node.chapterIds,
      };
    }
    const id = node.chapterId;
    const status = statuses[id];
    const count = clears.get(id)?.length ?? 0;
    const locked = !open.has(id);
    // Three clears on one day are still "Getting there", so never show a full ring for it.
    const shown = Math.min(count, MASTER_CLEARS - 1);
    const note = locked ? 'Locked' : {
      'not-started': 'Not started',
      learning: `Learning · ${shown} of ${MASTER_CLEARS}`,
      'getting-there': `Getting there · ${count < MASTER_CLEARS ? `${shown} of ${MASTER_CLEARS}` : 'one more on another day'}`,
      mastered: 'Mastered',
      refresh: 'Ready for a light refresh',
    }[status];
    const look: PlantLook = {
      id,
      state: status === 'not-started' ? 'stone' : status,
      tier: count - MASTER_CLEARS,
      clears: status === 'learning' || status === 'getting-there' ? shown : undefined,
    };
    return {
      key: id,
      kind: 'stage' as const,
      name: titles.get(id)!,
      note,
      locked,
      current: id === current,
      status,
      href: `/quiz?chapter=${id}`,
      art: ART.stage(look.state, { ...look, next: id === current }),
      look,
      train: [id],
    };
  };

  const hasChapterHierarchy = subject.chapters.some(c => Boolean(c.unitTitle && c.unitTitle.trim()));

  if (hasChapterHierarchy && ids.length > 0) {
    const groups = groupConsecutiveChapters(subject.chapters);
    const nodeItems = nodes.map((node, index) => ({ ...view(node), shadowed: index > reached, rawNode: node }));
    const whizPlants = nodeItems.flatMap(item => ('look' in item && item.look ? [item.look] : []));
    const whizKey = recentKey ?? current ?? nodeItems[0]?.key;
    const trainArt = ART.train();

    const makeDecor = (rowIdx: number, flip: boolean): Pick<ChapterUnit['rows'][number], 'topBed' | 'bottomBed' | 'scatter'> => ({
      topBed: BEDS[rowIdx % 2].map(([side, x, y, width, kind], k) => ({
        side: (side === 'near') !== flip ? 'left' : 'right',
        x, y, width, svg: ART.decor(kind, rowIdx + k),
      })),
      bottomBed: BEDS[(rowIdx + 1) % 2].map(([side, x, y, width, kind], k) => ({
        side: (side === 'near') !== flip ? 'left' : 'right',
        x, y, width, svg: ART.decor(kind, rowIdx + 1 + k),
      })),
      scatter: SCATTER[rowIdx % 3].map(([side, x, y, width, kind], k) => ({
        side, x, y, width, svg: ART.decor(kind, rowIdx + k),
      })),
    });

    const units: ChapterUnit[] = groups.map((group, gIdx) => {
      const groupSet = new Set(group.ids);
      const groupNodes = nodeItems.filter(item =>
        (item.rawNode.kind === 'stage' && groupSet.has(item.rawNode.chapterId))
        || (item.rawNode.kind === 'test'
          && item.rawNode.chapterIds.length === group.ids.length
          && item.rawNode.chapterIds.every(id => groupSet.has(id))),
      );
      const masteredCount = group.ids.filter(id => statuses[id] === 'mastered').length;
      const containsNext = current !== null && groupSet.has(current);
      const unitState: ChapterUnit['state'] = containsNext
        ? 'active'
        : masteredCount === group.ids.length
          ? 'completed'
          : 'upcoming';

      // Bottom-to-top climbing order: Stage 1 sits at the bottom, climbing up to the chapter test.
      const reversedNodes = [...groupNodes].reverse();
      const rows: ChapterUnit['rows'] = reversedNodes.map((item, idx) => {
        const flip = (reversedNodes.length - 1 - idx) % 2 === 0;
        return {
          key: item.key,
          kind: item.kind,
          name: item.name,
          note: item.note,
          locked: 'locked' in item ? item.locked : false,
          current: 'current' in item ? item.current : false,
          status: 'status' in item ? item.status : undefined,
          shadowed: item.shadowed,
          href: item.href,
          art: item.art,
          trainArt,
          train: item.train,
          look: 'look' in item ? item.look : undefined,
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
        state: unitState,
        rows,
      };
    });

    // If no chapter holds `NEXT` (e.g. subject 100% mastered), expand the final unit if incomplete or leave collapsed cleanly.
    if (current === null && !units.some(u => u.state === 'active') && units.length > 0) {
      units[units.length - 1].state = 'active';
    }
    units.reverse();

    const rawFinal = nodeItems.find(item => item.kind === 'final');
    const finalRow: TrailRow | null = rawFinal
      ? {
        key: rawFinal.key,
        kind: 'final',
        name: rawFinal.name,
        note: rawFinal.note,
        shadowed: rawFinal.shadowed,
        href: rawFinal.href,
        art: rawFinal.art,
        trainArt,
        train: rawFinal.train,
        hasWhiz: rawFinal.key === whizKey,
        flip: false,
      }
      : null;

    return (
      <main className="flex flex-1 flex-col">
        <div className="head">
          <div className="card px-4 py-3">
            <div className="flex items-center gap-2.5">
              <BackLink href="/" label="Back to subjects" />
              <h1 className="min-w-0 flex-1 truncate text-[1.35rem] leading-[1.15]">{subject.name}</h1>
            </div>
            <p className="sub text-sm">{mastered} of {ids.length} stages mastered · {prog.testsPassed} of {prog.testTotal} tests passed</p>
            <div className="progress" role="progressbar" aria-label="Stages mastered and tests passed" aria-valuemin={0} aria-valuemax={prog.steps} aria-valuenow={prog.done}>
              {prog.done > 0 && <i style={{ width: `${prog.steps ? (prog.done / prog.steps) * 100 : 0}%` }} />}
              {prog.refresh > 0 && <i className="due" style={{ width: `${prog.steps ? (prog.refresh / prog.steps) * 100 : 0}%` }} />}
            </div>
            <div className="mt-3"><PathPills subjectId={subjectId} owner={isOwner(user.email)} /></div>
          </div>
        </div>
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
  const rows = nodes.map((node, index) => ({ ...view(node), shadowed: index > reached })).reverse();
  const whiz = { at: recentKey ?? current ?? rows[0]?.key, plants: rows.flatMap(item => 'look' in item && item.look ? [item.look] : []) };

  const row = (item: (typeof rows)[number], index: number) => {
    const flip = index % 2 === 1;
    const last = index === rows.length - 1;
    const content = (
      <>
        <span className={`plant${'status' in item ? '' : ' marker'}`}>
          {'current' in item && item.current && <><span className="pulse" /><span className="next">Next</span></>}
          <Art svg={item.art} />
        </span>
        <span className="label relative">
          <b>{item.name}</b><small>{item.note}</small>
          {item.key === whiz.at && <WhizOnPath pathId={subjectId} flip={flip} prop={current ? 'wand' : 'mug'} {...whiz} />}
        </span>
      </>
    );
    return (
      <li key={item.key}>
        <div data-stage={item.key} className={['row', flip && 'flip', item.shadowed && 'shadowed', 'status' in item && item.status === 'refresh' && 'sleeping', 'locked' in item && item.locked && 'locked', 'current' in item && item.current && 'current'].filter(Boolean).join(' ')}>
          {'locked' in item && item.locked
            ? <LockedStage chapterId={item.key}>{content}</LockedStage>
            : <Link className="stage" href={item.href}>{content}</Link>}
          <Link className="train" href={`/train?chapters=${item.train.join(',')}`} aria-label={`Training: ${item.name}`}>
            <Art svg={ART.train()} />
          </Link>
          {'status' in item && item.status === 'mastered' && (
            <>
              <Bed index={index} flip={flip} edge="top" />
              {last && <Bed index={index + 1} flip={flip} edge="bottom" />}
            </>
          )}
        </div>
        {!last && (
          <div className={`stones${flip ? ' mirror' : ''}`} aria-hidden="true">
            <i /><i /><i />
            {!('status' in rows[index + 1] && rows[index + 1]?.status === 'mastered') && <Scatter index={index} />}
          </div>
        )}
      </li>
    );
  };

  const ahead = rows.filter(item => item.shadowed).length;

  return (
    <main className="flex flex-1 flex-col">
      <div className="head">
        <div className="card px-4 py-3">
          <div className="flex items-center gap-2.5">
            <BackLink href="/" label="Back to subjects" />
            <h1 className="min-w-0 flex-1 truncate text-[1.35rem] leading-[1.15]">{subject.name}</h1>
          </div>
          <p className="sub text-sm">{mastered} of {ids.length} stages mastered · {prog.testsPassed} of {prog.testTotal} tests passed</p>
          <div className="progress" role="progressbar" aria-label="Stages mastered and tests passed" aria-valuemin={0} aria-valuemax={prog.steps} aria-valuenow={prog.done}>
            {prog.done > 0 && <i style={{ width: `${prog.steps ? (prog.done / prog.steps) * 100 : 0}%` }} />}
            {prog.refresh > 0 && <i className="due" style={{ width: `${prog.steps ? (prog.refresh / prog.steps) * 100 : 0}%` }} />}
          </div>
          <div className="mt-3"><PathPills subjectId={subjectId} owner={isOwner(user.email)} /></div>
        </div>
      </div>
      <div className="pathbody">
        {ids.length >= 1 && ids.length <= 3 && <AddLectureCard subjectId={subjectId} />}
        {ahead > 0 && (
          <>
            <ol className="trail canopy">{rows.slice(0, ahead).map((item, index) => row(item, index))}</ol>
            <svg className="wave" viewBox="0 0 390 28" preserveAspectRatio="none" aria-hidden="true">
              <path d="M0 0H390V10C325 30 260 2 195 14S65 28 0 12z" />
            </svg>
          </>
        )}
        <ol className={`trail${ahead === 0 && whiz.at === rows[0]?.key ? ' whiztop' : ''}`}>{rows.slice(ahead).map((item, index) => row(item, ahead + index))}</ol>
        {ids.length === 0 && (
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
