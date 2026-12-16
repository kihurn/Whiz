'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type CSSProperties } from 'react';
import type { PlantLook } from '@/components/plant-motion';
import { Sheet } from '@/components/sheet';
import { WhizOnPath } from '@/components/whiz-on-path';
import type { Status } from '@/lib/progress';
import { activeKey } from '@/lib/quiz-outbox';
import { entry, savedSlots, type Entry } from '@/lib/quiz-slot';
import { outbox } from '../../quiz-sync';
import { LockedStage } from './locked-stage';
import { playSound } from '@/lib/sound';

export type TrailRow = {
  key: string;
  kind: 'stage' | 'test' | 'final';
  name: string;
  note: string;
  locked?: boolean;
  current?: boolean;
  status?: Status;
  shadowed: boolean;
  href: string;
  art: string;
  trainArt: string;
  train: string[];
  look?: PlantLook;
  hasWhiz?: boolean;
  flip?: boolean;
};

export type DecorItem = {
  side: 'left' | 'right';
  x: number;
  y: number;
  width: number;
  svg: string;
};

export type ChapterUnit = {
  key: string;
  title: string;
  stageCount: number;
  masteredCount: number;
  state: 'active' | 'completed' | 'upcoming';
  rows: (TrailRow & {
    topBed?: { side: 'left' | 'right'; x: number; y: number; width: number; svg: string }[];
    bottomBed?: { side: 'left' | 'right'; x: number; y: number; width: number; svg: string }[];
    scatter?: DecorItem[];
  })[];
};

function Art({ svg }: { svg: string }) {
  return <span className="block" dangerouslySetInnerHTML={{ __html: svg }} />;
}

function TrailStageRow({
  item,
  index,
  last,
  nextRowMastered,
  subjectId,
  prop,
  whizAt,
  whizPlants,
  onOpenNode,
}: {
  item: ChapterUnit['rows'][number];
  index: number;
  last: boolean;
  nextRowMastered: boolean;
  subjectId: string;
  prop: 'wand' | 'mug';
  whizAt: string | undefined;
  whizPlants: PlantLook[];
  onOpenNode: (item: TrailRow) => void;
}) {
  const flip = item.flip ?? index % 2 === 1;
  const content = (
    <>
      <span className={`plant${item.kind === 'stage' ? '' : ' marker'}`}>
        {item.current && <><span className="pulse" /><span className="next">Next</span></>}
        <Art svg={item.art} />
      </span>
      <span className="label relative">
        <b>{item.name}</b>
        <small>{item.note}</small>
        {item.hasWhiz && <WhizOnPath pathId={subjectId} flip={flip} prop={prop} at={whizAt ?? item.key} plants={whizPlants} />}
      </span>
    </>
  );

  if (item.kind === 'test' || item.kind === 'final') {
    return (
      <li>
        <div
          data-stage={item.key}
          className={['row', flip && 'flip', item.shadowed && 'shadowed'].filter(Boolean).join(' ')}
        >
          <button
            type="button"
            className="stage rounded-2xl border-2 border-dashed border-[var(--amber-border)] bg-[var(--amber-tint)]/75 p-2 text-left"
            onPointerDown={() => playSound('button-thud')}
            onClick={() => onOpenNode(item)}
          >
            {content}
          </button>
        </div>
        {!last && (
          <div className={`stones${flip ? ' mirror' : ''}`} aria-hidden="true">
            <i /><i /><i />
          </div>
        )}
      </li>
    );
  }

  return (
    <li>
      <div
        data-stage={item.key}
        className={[
          'row',
          flip && 'flip',
          item.shadowed && 'shadowed',
          item.status === 'refresh' && 'sleeping',
          item.locked && 'locked',
          item.current && 'current',
        ].filter(Boolean).join(' ')}
      >
        {item.locked
          ? <LockedStage chapterId={item.key}>{content}</LockedStage>
          : (
            <button
              type="button"
              className="stage text-left"
              onPointerDown={() => playSound('button-thud')}
              onClick={() => onOpenNode(item)}
            >
              {content}
            </button>
          )}
        <Link className="train" href={`/train?chapters=${item.train.join(',')}`} aria-label={`Training: ${item.name}`}>
          <Art svg={item.trainArt} />
        </Link>
        {item.status === 'mastered' && item.topBed && item.topBed.map((d, k) => (
          <span
            key={`top-${k}`}
            className="decor"
            style={{ width: d.width, [d.side]: d.x, top: -d.y } as CSSProperties}
            dangerouslySetInnerHTML={{ __html: d.svg }}
          />
        ))}
        {item.status === 'mastered' && last && item.bottomBed && item.bottomBed.map((d, k) => (
          <span
            key={`bot-${k}`}
            className="decor"
            style={{ width: d.width, [d.side]: d.x, bottom: -d.y } as CSSProperties}
            dangerouslySetInnerHTML={{ __html: d.svg }}
          />
        ))}
      </div>
      {!last && (
        <div className={`stones${flip ? ' mirror' : ''}`} aria-hidden="true">
          <i /><i /><i />
          {!nextRowMastered && item.scatter?.map((d, k) => (
            <span
              key={k}
              className="decor"
              style={{ width: d.width, [d.side]: `${d.x}px`, top: d.y } as CSSProperties}
              dangerouslySetInnerHTML={{ __html: d.svg }}
            />
          ))}
        </div>
      )}
    </li>
  );
}

export function PathTrail({
  userId,
  subjectId,
  units,
  finalRow,
  whizProp,
  whizAt,
  whizPlants,
}: {
  userId: string;
  subjectId: string;
  units: ChapterUnit[];
  finalRow: ChapterUnit['rows'][number] | null;
  whizProp: 'wand' | 'mug';
  whizAt: string | undefined;
  whizPlants: PlantLook[];
}) {
  const router = useRouter();
  const gateDialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState<{ gate: Entry; targetHref: string; targetKey: string } | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(units.map(u => [u.key, u.state === 'active' || u.rows.some(r => r.hasWhiz)])),
  );

  const toggle = (key: string) => {
    setExpanded(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const handleOpenNode = (item: TrailRow) => {
    const validSlots = typeof localStorage === 'undefined'
      ? []
      : savedSlots(localStorage, userId).filter(s => s.answered > 0);

    if (validSlots.length === 0) {
      router.push(item.href);
      return;
    }

    const targetId = item.kind === 'stage' ? item.key : `${subjectId}:${item.key}`;
    const found = entry(validSlots, targetId);
    if (found.kind === 'resume' || found.kind === 'overwrite') {
      setPending({ gate: found, targetHref: item.href, targetKey: targetId });
      if (!gateDialog.current?.open) {
        gateDialog.current?.showModal();
      }
      return;
    }

    router.push(item.href);
  };

  const closeSheet = () => {
    gateDialog.current?.close();
    setPending(null);
  };

  const resuming = pending?.gate.kind === 'resume';
  const otherSlot = pending?.gate.kind === 'overwrite' ? pending.gate.slots[0] : undefined;
  const activeSlot = resuming && pending?.gate.kind === 'resume' ? pending.gate.slot : otherSlot;

  return (
    <div className="flex flex-col pb-[calc(52px+env(safe-area-inset-bottom))]">
      {finalRow && (
        finalRow.shadowed ? (
          <>
            <ol className="trail canopy !pb-2">
              <TrailStageRow
                item={finalRow}
                index={0}
                last
                nextRowMastered={false}
                subjectId={subjectId}
                prop={whizProp}
                whizAt={whizAt}
                whizPlants={whizPlants}
                onOpenNode={handleOpenNode}
              />
            </ol>
            <svg className="wave" viewBox="0 0 390 28" preserveAspectRatio="none" aria-hidden="true">
              <path d="M0 0H390V10C325 30 260 2 195 14S65 28 0 12z" />
            </svg>
          </>
        ) : (
          <ol className={`trail !pb-2 ${finalRow.hasWhiz ? 'whiztop' : 'pt-2'}`}>
            <TrailStageRow
              item={finalRow}
              index={0}
              last
              nextRowMastered={false}
              subjectId={subjectId}
              prop={whizProp}
              whizAt={whizAt}
              whizPlants={whizPlants}
              onOpenNode={handleOpenNode}
            />
          </ol>
        )
      )}

      <div className="flex flex-col gap-3 px-3 pt-2">
        {units.map(unit => {
          const isOpen = Boolean(expanded[unit.key]);
          const isCompleted = unit.state === 'completed';
          const isUpcoming = unit.state === 'upcoming';
          return (
            <section key={unit.key} className="flex flex-col gap-2" aria-label={unit.title}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggle(unit.key)}
                className={`flex w-full items-center gap-3 border-2 border-b-4 rounded-2xl px-4 py-3 text-left transition-colors ${isCompleted
                  ? 'border-[var(--green-border)] bg-[var(--green-tint)] text-[var(--green-ink)]'
                  : isUpcoming
                    ? 'border-[var(--border-default)] bg-[var(--bg-surface-subtle)] text-[var(--ink-secondary)]'
                    : 'border-[var(--border-default)] bg-white text-[var(--ink-primary)]'
                  }`}
              >
                <div className="min-w-0 flex-1">
                  <b className="block font-[family-name:var(--font-display)] text-base leading-snug wrap-anywhere">
                    {unit.title}
                  </b>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold tabular-nums opacity-85">
                      {unit.masteredCount} of {unit.stageCount} {unit.stageCount === 1 ? 'stage' : 'stages'}
                    </span>
                    {isCompleted && (
                      <span className="inline-flex items-center rounded-full border border-[var(--green-border)] bg-white/80 px-2.5 py-0.5 text-[11px] font-extrabold text-[var(--green-ink)]">
                        Completed ✓
                      </span>
                    )}
                  </div>
                </div>
                <svg
                  viewBox="0 0 20 20"
                  width={20}
                  height={20}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  className={`shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                >
                  <path d="M5 7.5l5 5 5-5" />
                </svg>
              </button>

              {isOpen && (
                <ol
                  className={`trail !pb-2 ${unit.rows[0]?.hasWhiz
                    ? 'whiztop'
                    : unit.rows[0]?.current
                      ? 'pt-7'
                      : 'pt-2'
                    }`}
                >
                  {unit.rows.map((item, idx) => (
                    <TrailStageRow
                      key={item.key}
                      item={item}
                      index={idx}
                      last={idx === unit.rows.length - 1}
                      nextRowMastered={unit.rows[idx + 1]?.status === 'mastered'}
                      subjectId={subjectId}
                      prop={whizProp}
                      whizAt={whizAt}
                      whizPlants={whizPlants}
                      onOpenNode={handleOpenNode}
                    />
                  ))}
                </ol>
              )}
            </section>
          );
        })}
      </div>

      <Sheet dialogRef={gateDialog} label={resuming ? 'Pick up where you left off?' : 'Replace your unfinished quiz?'}>
        {pending && activeSlot && (
          <>
            <h2>{resuming ? 'Pick up where you left off?' : 'Replace your unfinished quiz?'}</h2>
            <p className="sub mt-1.5">
              {resuming
                ? `You paused this stage after ${activeSlot.answered} of ${activeSlot.total} questions. Resume or restart from scratch.`
                : `You have an unfinished quiz${activeSlot.title ? ` in ${activeSlot.title}` : ''} (${activeSlot.answered} of ${activeSlot.total} questions). Starting this will discard that progress.`}
            </p>
            <div className="actions mt-5">
              {resuming ? (
                <>
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => {
                      const href = pending.targetHref;
                      closeSheet();
                      router.push(href);
                    }}
                  >
                    Resume (Question {activeSlot.answered + 1} of {activeSlot.total})
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      outbox.keep(activeKey(userId, pending.targetKey), null);
                      const href = pending.targetHref;
                      closeSheet();
                      router.push(href);
                    }}
                  >
                    Restart from scratch
                  </button>
                  <button type="button" className="btn" onClick={closeSheet}>
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => {
                      const chapter = activeSlot.chapterId;
                      closeSheet();
                      router.push(`/quiz?chapter=${chapter}`);
                    }}
                  >
                    Continue {activeSlot.title || 'unfinished quiz'}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      if (pending.gate.kind === 'overwrite') {
                        pending.gate.slots.forEach(s => outbox.keep(s.key, null));
                      }
                      outbox.keep(activeKey(userId, pending.targetKey), null);
                      const href = pending.targetHref;
                      closeSheet();
                      router.push(href);
                    }}
                  >
                    Start new &amp; discard old
                  </button>
                  <button type="button" className="btn" onClick={closeSheet}>
                    Cancel
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </Sheet>
    </div>
  );
}