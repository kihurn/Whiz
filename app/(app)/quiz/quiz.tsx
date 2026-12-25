'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { QuizProgress } from '@/components/quiz-progress';
import { Sheet } from '@/components/sheet';
import { SourceLink } from '@/components/source-sheet';
import { useKeys } from '@/components/use-keys';
import { WhizMascot } from '@/components/whiz-mascot';
import { WhizStreak } from '@/components/whiz-streak';
import { ART } from '@/lib/art';
import { MASTER_CLEARS, type Status } from '@/lib/progress';
import { mergeSeenIds, readAnsweredIds, recordAnsweredId } from '@/lib/quiz-answered';
import { activeKey, staleGame } from '@/lib/quiz-outbox';
import { entry, savedSlots, type Entry } from '@/lib/quiz-slot';
import {
  STAGE_HEARTS,
  STAGE_SIZE,
  STRUCTURED_PASS_RATIO,
  answer,
  formatQuestionAnswer,
  heartsLeft,
  newRound,
  outcome,
  pickId,
  resultCue,
  streak,
  type QuizQuestion,
  type Round,
} from '@/lib/round';
import { selectQuestions, shuffleOptions, stageMix, stageSelectionOptions } from '@/lib/selection';
import { outbox } from '../quiz-sync';
import { useStudyTime } from '../use-study-time';
import type { Finished, saveQuiz } from './actions';
import { playSound } from '@/lib/sound';

export type Question = QuizQuestion;
type Saved = Awaited<ReturnType<typeof saveQuiz>>;
type Game = { round: Round; questions: Question[]; startedAt: number; finishedAt?: number; saved?: Saved; title?: string; parked?: boolean; left?: boolean };
type Props = {
  userId: string;
  chapterId: string;
  title: string;
  backHref: string;
  questions: Question[];
  seen: string[];
  stageIndex: number;
  status: Status;
  clears: number;
  hideScores: boolean;
};

function deal(questions: Question[], title: string): Game {
  const sessionId = crypto.randomUUID();
  return { round: newRound(sessionId, questions.map(q => q.id), STAGE_HEARTS), questions: shuffleOptions(questions, sessionId), startedAt: Date.now(), title };
}

// `live`: whether a question can still be asked. An import may have replaced some since this round was dealt,
// and the server would refuse it at the end, so it is dropped now. A finished round is left to its save.
export function stored(key: string, live: (id: string) => boolean): Game | null {
  const game = outbox.read<Game>(key);
  if (!Array.isArray(game?.round?.questionIds) || !Array.isArray(game.questions)
    || !game.round.questionIds.every((id, i) => game.questions[i]?.id === id)) return null;
  const outdated = outcome(game.round) === 'playing' && !game.round.questionIds.every(live);
  if (!outdated && !staleGame(game, Date.now())) return game;
  outbox.keep(key, null);
  return null;
}

export const focusOnMount = (element: HTMLElement | null) => element?.focus();

const noSubscribe = () => () => { };

function unparkGame(game: Game): Game {
  const copy = { ...game };
  delete copy.parked;
  return copy;
}

function makeIds(prefix: string, count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    out.push(`${prefix}-${i}`);
  }
  return out;
}

function withOccurrenceKeys<T>(items: readonly T[], signature: (item: T) => string) {
  const counts = new Map<string, number>();
  return items.map(item => {
    const base = signature(item);
    const seen = (counts.get(base) ?? 0) + 1;
    counts.set(base, seen);
    return { key: `${base}#${seen}`, item };
  });
}

type GateEntry = Extract<Entry, { kind: 'resume' | 'overwrite' }>;
type GateSlot = Extract<Entry, { kind: 'resume' }>['slot'];

function gateOverwriteNote(slot: GateSlot): string {
  const inTitle = slot.title ? ` in ${slot.title}` : '';
  return `You have an unfinished quiz${inTitle} (${slot.answered} of ${slot.total} questions). Starting this stage will discard that progress.`;
}

function QuizGateView({
  gate,
  gateDialog,
  backHref,
  onResume,
  onRestart,
  onDiscardOld,
}: Readonly<{
  gate: GateEntry;
  gateDialog: React.RefObject<HTMLDialogElement | null>;
  backHref: string;
  onResume: () => void;
  onRestart: () => void;
  onDiscardOld: () => void;
}>) {
  const resuming = gate.kind === 'resume';
  const slot = gate.kind === 'resume' ? gate.slot : gate.slots[0];
  const titleText = resuming ? 'Pick up where you left off?' : 'Replace your unfinished quiz?';
  const descText = resuming
    ? `You paused this stage after ${slot.answered} of ${slot.total} questions. Resume or restart from scratch.`
    : gateOverwriteNote(slot);

  return (
    <main className="flex-1">
      <Sheet dialogRef={gateDialog} label={titleText}>
        <h2 className="outline-none" tabIndex={-1} ref={focusOnMount}>
          {titleText}
        </h2>
        <p className="sub mt-1.5">{descText}</p>
        <div className="actions mt-5">
          {resuming ? (
            <>
              <button type="button" className="btn primary" onClick={onResume}>
                Resume (Question {slot.answered + 1} of {slot.total})
              </button>
              <button type="button" className="btn" onClick={onRestart}>
                Restart from scratch
              </button>
              <Link className="btn" href={backHref}>Cancel</Link>
            </>
          ) : (
            <>
              <Link className="btn primary" href={`/quiz?chapter=${slot.chapterId}`}>
                Continue {slot.title || 'unfinished quiz'}
              </Link>
              <button type="button" className="btn" onClick={onDiscardOld}>
                Start new &amp; discard old
              </button>
              <Link className="btn" href={backHref}>Cancel</Link>
            </>
          )}
        </div>
      </Sheet>
    </main>
  );
}

export function Quiz(props: Readonly<Props>) {
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);
  if (props.questions.length === 0) {
    return (
      <main className="flex flex-col gap-4 p-4">
        <p className="card sub p-6 text-center">No questions here yet</p>
        <Link className="btn" href={props.backHref}>Back to path</Link>
      </main>
    );
  }
  return inBrowser ? <Player {...props} /> : <main className="flex-1" />;
}

function Player({ userId, chapterId, title, backHref, questions: bank, seen, stageIndex, status, clears, hideScores }: Readonly<Props>) {
  const key = activeKey(userId, chapterId);
  const live = (id: string) => bank.some(q => q.id === id);
  const dealFresh = () => {
    const localAnswered = typeof localStorage === 'undefined' ? [] : readAnsweredIds(localStorage, userId, chapterId);
    const combinedSeen = mergeSeenIds(seen, localAnswered);
    const picked = selectQuestions(
      bank,
      STAGE_SIZE,
      combinedSeen,
      stageMix(stageIndex),
      Math.random,
      stageSelectionOptions(stageIndex),
    );
    return deal(picked, title);
  };
  const [game, setGame] = useState<Game>(() => stored(key, live) ?? dealFresh());
  const { round } = game;
  const [gate, setGate] = useState<GateEntry | null>(() => {
    const own = stored(key, live);
    if (own && outcome(own.round) !== 'playing') return null;
    const validSlots = savedSlots(localStorage, userId).filter(s => s.answered > 0);
    const found = entry(validSlots, chapterId);
    return found.kind === 'resume' || found.kind === 'overwrite' ? found : null;
  });

  const router = useRouter();
  const gateDialog = useRef<HTMLDialogElement>(null);
  const gateResolved = useRef(false);

  useEffect(() => {
    const dialog = gateDialog.current;
    if (!gate || !dialog) return;
    if (!dialog.open) dialog.showModal();
    const handleClose = () => {
      if (!gateResolved.current) router.replace(backHref);
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [gate, backHref, router]);

  const [index, setIndex] = useState(round.answers.length);
  const [review, setReview] = useState(false);
  const done = outcome(round) !== 'playing';
  const over = done && index >= round.answers.length;
  useStudyTime(userId, round.sessionId, gate ? 'paused' : over ? null : index);

  const heard = useSyncExternalStore(outbox.subscribe, () => outbox.result(round.sessionId) as { saved?: Saved } | undefined, () => undefined);
  const result = heard?.saved !== undefined || game.saved === undefined ? heard : { saved: game.saved };

  // Only persist an active round once at least 1 question has been answered (and only after passing any gate)
  useEffect(() => {
    if (gate) return;
    if (!done) {
      if (round.answers.length > 0) {
        outbox.keep(key, game);
      } else {
        outbox.keep(key, null);
      }
    }
  }, [key, game, done, round.answers.length, gate]);

  // Warn on browser tab close / reload if a quiz is actively in progress
  useEffect(() => {
    if (gate || done || round.answers.length === 0) return;
    const warnUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warnUnload);
    return () => window.removeEventListener('beforeunload', warnUnload);
  }, [gate, done, round.answers.length]);

  useEffect(() => {
    if (!done || game.saved !== undefined || outbox.result(round.sessionId)?.saved !== undefined) return;
    outbox.keep(key, game);
    outbox.put(userId, {
      sessionId: round.sessionId,
      chapterId,
      startedAt: game.startedAt,
      finishedAt: game.finishedAt,
      questionIds: round.questionIds,
      picks: round.answers.map(a => ({ questionId: a.questionId, optionId: a.optionId, ms: a.ms })),
    } satisfies Finished);
    void outbox.sync(userId);
  }, [userId, chapterId, key, game, round, done]);

  const choose = (questionId: string, optionId: string, correct: boolean, ms: number) => {
    try {
      recordAnsweredId(localStorage, userId, chapterId, questionId);
    } catch { }
    const next = answer(round, { questionId, optionId, correct, ms });
    if (next !== round) {
      playSound(correct ? 'correct' : 'wrong');
      setGame({ ...game, round: next, finishedAt: outcome(next) === 'playing' ? undefined : Date.now() });
    }
  };

  const discardCurrent = () => {
    outbox.keep(key, null);
  };

  const leave = () => {
    if (result?.saved !== undefined) outbox.keep(key, null);
    else outbox.keep(key, { ...game, left: true });
  };

  const again = () => {
    if (navigator.onLine && result?.saved) {
      leave();
      return location.reload();
    }
    const fresh = dealFresh();
    outbox.keep(key, null);
    setGame(fresh);
    setIndex(0);
    setReview(false);
  };

  if (gate) {
    return (
      <QuizGateView
        gate={gate}
        gateDialog={gateDialog}
        backHref={backHref}
        onResume={() => {
          gateResolved.current = true;
          setGame(unparkGame(game));
          gateDialog.current?.close();
          setGate(null);
        }}
        onRestart={() => {
          outbox.keep(key, null);
          gateResolved.current = true;
          setGame(dealFresh());
          setIndex(0);
          gateDialog.current?.close();
          setGate(null);
        }}
        onDiscardOld={() => {
          if (gate.kind === 'overwrite') {
            gate.slots.forEach(s => outbox.keep(s.key, null));
          }
          outbox.keep(key, null);
          gateResolved.current = true;
          setGame(dealFresh());
          setIndex(0);
          gateDialog.current?.close();
          setGate(null);
        }}
      />
    );
  }

  if (over) {
    return (
      <Results
        round={round}
        questions={game.questions}
        chapterId={chapterId}
        title={title}
        backHref={backHref}
        status={status}
        clears={clears}
        hideScores={hideScores}
        result={result}
        review={review}
        onReview={() => setReview(true)}
        onAgain={again}
        onLeave={leave}
      />
    );
  }

  return (
    <Question
      key={game.questions[index].id}
      question={game.questions[index]}
      chapterId={chapterId}
      round={round}
      index={index}
      backHref={backHref}
      onChoose={choose}
      onNext={() => setIndex(index + 1)}
      onExit={() => outbox.keep(key, { ...game, parked: true })}
      onDiscard={discardCurrent}
    />
  );
}

export function Art({ svg, className = '' }: Readonly<{ svg: string; className?: string }>) {
  return <span className={`block ${className}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}

const tick = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="12" fill="#36963B" />
    <path className="tick" pathLength="1" d="M6 12.5l4 4 8-9" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const canonicalMatching = (value: string) => value.split(',').map(s => s.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b)).join(',');

function parseSavedStructured(picked: Round['answers'][number] | undefined) {
  if (!picked) return null;
  try {
    return JSON.parse(picked.optionId) as { text?: string; checked?: number[] };
  } catch {
    return { text: '', checked: [] };
  }
}

function StructuredQuestionBody({
  question,
  picked,
  shownAt,
  onChoose,
}: Readonly<{
  question: Question;
  picked: Round['answers'][number] | undefined;
  shownAt: number;
  onChoose: (questionId: string, optionId: string, correct: boolean, ms: number) => void;
}>) {
  const [typedAnswer, setTypedAnswer] = useState('');
  const [rubricOpen, setRubricOpen] = useState(false);
  const [checkedPoints, setCheckedPoints] = useState<number[]>([]);

  const keyPoints = question.keyPoints ?? [];
  const marks = question.marks ?? Math.max(1, keyPoints.length);
  const savedStructured = parseSavedStructured(picked);
  const activeChecked = savedStructured?.checked ?? checkedPoints;
  const minPassCount = Math.ceil(keyPoints.length * STRUCTURED_PASS_RATIO);
  const showsRubric = Boolean(picked) || rubricOpen;
  const keyedPoints = withOccurrenceKeys(keyPoints, pt => pt).map((entryItem, idx) => ({ ...entryItem, idx }));

  const togglePoint = (idx: number) => {
    setCheckedPoints(prev => (prev.includes(idx) ? prev.filter(x => x !== idx) : [...prev, idx]));
  };

  return (
    <div className="mt-3 flex flex-col gap-3">
      <p className="sub text-xs font-bold uppercase tracking-wide">
        Structured Question · {marks} {marks === 1 ? 'mark' : 'marks'}
      </p>

      {!showsRubric ? (
        <>
          <textarea
            aria-label="Your written answer"
            rows={4}
            maxLength={2000}
            placeholder="Write your answer here before checking the model solution..."
            className="ta !min-h-[120px] rounded-2xl border-2 border-[var(--border-default)] bg-white p-3.5 text-[15px]"
            value={typedAnswer}
            onChange={e => setTypedAnswer(e.target.value)}
          />
          <button
            type="button"
            className="btn primary"
            onClick={() => setRubricOpen(true)}
          >
            Check Answer
          </button>
        </>
      ) : (
        <>
          {(picked ? savedStructured?.text : typedAnswer.trim()) && (
            <div className="rounded-2xl border-2 border-[var(--border-default)] bg-[var(--bg-surface-subtle)] p-3.5 text-sm">
              <b className="block font-[family-name:var(--font-display)] text-xs uppercase tracking-wide text-[var(--ink-secondary)]">Your answer</b>
              <p className="mt-1 whitespace-pre-line">{picked ? savedStructured?.text : typedAnswer}</p>
            </div>
          )}

          <div className="rounded-2xl border-2 border-[var(--green-border)] bg-[var(--green-tint)] p-3.5 text-sm text-[var(--green-ink)]">
            <b className="block font-[family-name:var(--font-display)] text-xs uppercase tracking-wide">Model Answer</b>
            <p className="mt-1 whitespace-pre-line font-semibold">{question.modelAnswer}</p>
          </div>

          <div className="rounded-2xl border-2 border-[var(--border-default)] bg-white p-3.5">
            <div className="flex items-center justify-between gap-2">
              <b className="font-[family-name:var(--font-display)] text-sm">Self-Grade Rubric Checklist</b>
              <span className="sub text-xs font-bold tabular-nums">
                {activeChecked.length} / {keyPoints.length} points (pass ≥ {minPassCount})
              </span>
            </div>
            <p className="sub mt-0.5 text-xs">Check each marking point you covered in your answer (1 mark each).</p>

            <div className="mt-2.5 flex flex-col gap-2">
              {keyedPoints.map(({ key: ptKey, item: pt, idx }) => {
                const isChecked = activeChecked.includes(idx);
                return (
                  <button
                    key={ptKey}
                    type="button"
                    disabled={picked !== undefined}
                    aria-pressed={isChecked}
                    onClick={() => togglePoint(idx)}
                    className={`flex min-h-11 items-start gap-2.5 rounded-xl border-2 border-b-4 px-3 py-2.5 text-left text-sm transition-colors ${isChecked
                      ? 'border-[var(--green-primary)] bg-[var(--green-tint)] text-[var(--green-ink)] font-semibold'
                      : 'border-[var(--border-default)] bg-white text-[var(--ink-primary)]'
                      }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border-2 text-xs font-black ${isChecked
                        ? 'border-[var(--green-primary)] bg-[var(--green-primary)] text-white'
                        : 'border-[var(--border-lip)] bg-white'
                        }`}
                    >
                      {isChecked ? '✓' : ''}
                    </span>
                    <span className="min-w-0 flex-1 wrap-anywhere">{pt}</span>
                  </button>
                );
              })}
            </div>

            {!picked && (
              <button
                type="button"
                className="btn primary mt-3"
                onClick={e => {
                  const isRight = keyPoints.length > 0 && checkedPoints.length / keyPoints.length >= STRUCTURED_PASS_RATIO;
                  onChoose(
                    question.id,
                    JSON.stringify({ text: typedAnswer.trim(), checked: [...checkedPoints].sort((a, b) => a - b) }),
                    isRight,
                    e.timeStamp - shownAt,
                  );
                }}
              >
                Confirm Self-Grade ({checkedPoints.length}/{keyPoints.length})
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function matchingLeftCardClass(state: { isCorrect: boolean; isWrong: boolean; isSelected: boolean; matched: boolean }): string {
  if (state.isCorrect) return 'border-[var(--green-primary)] bg-[var(--green-tint)] text-[var(--green-ink)]';
  if (state.isWrong) return 'border-[var(--coral-soft)] bg-[var(--coral-tint)] text-[var(--coral-ink)]';
  if (state.isSelected) return 'border-[var(--green-primary)] bg-[var(--green-tint)] text-[var(--green-ink)]';
  if (state.matched) return 'border-[var(--green-border)] bg-[var(--green-tint)]/65 text-[var(--green-ink)]';
  return 'border-[var(--border-default)] bg-white text-[var(--ink-primary)]';
}

function matchingRightCardClass(state: { isRightCorrect: boolean; isRightWrong: boolean; paired: boolean; hasActiveLeft: boolean }): string {
  if (state.isRightCorrect) return 'border-[var(--green-primary)] bg-[var(--green-tint)] text-[var(--green-ink)]';
  if (state.isRightWrong) return 'border-[var(--coral-soft)] bg-[var(--coral-tint)] text-[var(--coral-ink)]';
  if (state.paired) return 'border-[var(--green-border)] bg-[var(--green-tint)]/65 text-[var(--green-ink)]';
  if (state.hasActiveLeft) return 'border-[var(--green-border)] bg-white text-[var(--ink-primary)]';
  return 'border-[var(--border-default)] bg-[var(--bg-surface-subtle)] text-[var(--ink-secondary)]';
}

function MatchingQuestionBody({
  question,
  picked,
  shownAt,
  onChoose,
}: Readonly<{
  question: Question;
  picked: Round['answers'][number] | undefined;
  shownAt: number;
  onChoose: (questionId: string, optionId: string, correct: boolean, ms: number) => void;
}>) {
  const [activeLeft, setActiveLeft] = useState<string | null>(null);
  const [pairs, setPairs] = useState<Record<string, string>>({});

  const leftItems = question.leftItems ?? [];
  const rightItems = question.rightItems ?? [];
  const correctMap = new Map(question.correct.split(',').map(p => p.split(':') as [string, string]));
  const activePairs: Record<string, string> = picked
    ? Object.fromEntries(picked.optionId.split(',').map(p => p.split(':') as [string, string]))
    : pairs;
  const rightToLeft = new Map(Object.entries(activePairs).map(([l, r]) => [r, l]));
  const pairNumberByLeft = new Map(Object.keys(activePairs).map((l, idx) => [l, idx + 1]));
  const pairNumberByRight = new Map(Object.entries(activePairs).map(([, r], idx) => [r, idx + 1]));
  const rightTextById = new Map(rightItems.map(r => [r.id, r.text]));

  const tapLeft = (lid: string) => {
    if (picked) return;
    if (pairs[lid]) {
      const next = { ...pairs };
      delete next[lid];
      setPairs(next);
      setActiveLeft(lid);
      return;
    }
    setActiveLeft(prev => (prev === lid ? null : lid));
  };

  const tapRight = (rid: string) => {
    if (picked || !activeLeft) return;
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(pairs)) {
      if (k !== activeLeft && v !== rid) next[k] = v;
    }
    next[activeLeft] = rid;
    setPairs(next);
    setActiveLeft(null);
  };

  const allMatched = leftItems.length > 0 && leftItems.every(l => Boolean(pairs[l.id]));

  return (
    <div className="mt-3 flex flex-col gap-3">
      <p className="sub text-xs font-bold uppercase tracking-wide">
        Tap a left item, then tap its matching right item
      </p>

      <div className="grid grid-cols-2 gap-2.5">
        <div className="flex flex-col gap-2">
          {leftItems.map(l => {
            const matchedRid = activePairs[l.id];
            const pNum = pairNumberByLeft.get(l.id);
            const isCorrect = Boolean(picked && matchedRid === correctMap.get(l.id));
            const isWrong = Boolean(picked && matchedRid !== correctMap.get(l.id));
            const styleClass = matchingLeftCardClass({
              isCorrect,
              isWrong,
              isSelected: activeLeft === l.id,
              matched: Boolean(matchedRid),
            });
            return (
              <button
                key={l.id}
                type="button"
                disabled={picked !== undefined}
                aria-pressed={picked ? undefined : activeLeft === l.id}
                onClick={() => tapLeft(l.id)}
                className={`flex min-h-14 flex-col justify-center gap-1 rounded-2xl border-2 border-b-4 px-3 py-2.5 text-left text-xs font-semibold transition-colors ${styleClass}`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <span className="wrap-anywhere">{l.text}</span>
                  {pNum && (
                    <span className="inline-grid size-5 shrink-0 place-items-center rounded-full bg-[var(--green-primary)] text-[11px] font-black text-white">
                      {pNum}
                    </span>
                  )}
                </div>
                {isWrong && (
                  <span className="text-[11px] font-bold">
                    Correct: {rightTextById.get(correctMap.get(l.id) ?? '')}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2">
          {rightItems.map(r => {
            const pairedLeft = rightToLeft.get(r.id);
            const pNum = pairNumberByRight.get(r.id);
            const isRightCorrect = Boolean(picked && pairedLeft && correctMap.get(pairedLeft) === r.id);
            const isRightWrong = Boolean(picked && pairedLeft && correctMap.get(pairedLeft) !== r.id);
            const styleClass = matchingRightCardClass({
              isRightCorrect,
              isRightWrong,
              paired: Boolean(pairedLeft),
              hasActiveLeft: Boolean(activeLeft),
            });
            return (
              <button
                key={r.id}
                type="button"
                disabled={picked !== undefined || (!activeLeft && !pairedLeft)}
                onClick={() => tapRight(r.id)}
                className={`flex min-h-14 items-center justify-between gap-1.5 rounded-2xl border-2 border-b-4 px-3 py-2.5 text-left text-xs font-semibold transition-colors ${styleClass}`}
              >
                <span className="wrap-anywhere">{r.text}</span>
                {pNum && (
                  <span className="inline-grid size-5 shrink-0 place-items-center rounded-full bg-[var(--green-primary)] text-[11px] font-black text-white">
                    {pNum}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {!picked && (
        <button
          type="button"
          className="btn primary mt-2"
          disabled={!allMatched}
          onClick={e => {
            const serialized = canonicalMatching(
              leftItems.map(l => `${l.id}:${pairs[l.id]}`).join(','),
            );
            const isRight = serialized === canonicalMatching(question.correct);
            onChoose(question.id, serialized, isRight, e.timeStamp - shownAt);
          }}
        >
          Check answer
        </button>
      )}
    </div>
  );
}

function resolveFilledWord(
  picked: Round['answers'][number] | undefined,
  savedWords: string[] | null,
  slotBankIds: (string | null)[],
  bankById: Map<string, string>,
  idx: number,
): string {
  if (picked) return savedWords?.[idx] ?? '';
  const bankId = slotBankIds[idx];
  return bankId ? (bankById.get(bankId) ?? '') : '';
}

function clozeSlotClass(state: { slotCorrect: boolean; slotWrong: boolean; filledWord: string }): string {
  if (state.slotCorrect) return 'border-[var(--green-primary)] bg-[var(--green-tint)] text-[var(--green-ink)]';
  if (state.slotWrong) return 'border-[var(--coral-soft)] bg-[var(--coral-tint)] text-[var(--coral-ink)]';
  if (state.filledWord) return 'border-[var(--green-border)] bg-[var(--green-tint)] text-[var(--green-ink)]';
  return 'border-dashed border-[var(--border-lip)] bg-[var(--bg-surface-subtle)] text-[var(--ink-muted)]';
}

function parseSavedClozeWords(picked: Round['answers'][number] | undefined): string[] | null {
  if (!picked) return null;
  try {
    return JSON.parse(picked.optionId) as string[];
  } catch {
    return [];
  }
}

function ClozeQuestionBody({
  question,
  picked,
  shownAt,
  onChoose,
}: Readonly<{
  question: Question;
  picked: Round['answers'][number] | undefined;
  shownAt: number;
  onChoose: (questionId: string, optionId: string, correct: boolean, ms: number) => void;
}>) {
  const template = question.template ?? '';
  const blanks = question.blanks ?? [];
  const bank = question.bank ?? [];
  const [slotBankIds, setSlotBankIds] = useState<(string | null)[]>(() => new Array<string | null>(blanks.length).fill(null));

  const bankById = new Map(bank.map(b => [b.id, b.text]));
  const savedWords = parseSavedClozeWords(picked);
  const usedBankIds = new Set(slotBankIds.filter((id): id is string => id !== null));
  const keyedSegments = withOccurrenceKeys(template.split(/(\{\{\d+\}\})/g), part => part);
  const allFilled = blanks.length > 0 && slotBankIds.every(id => id !== null);

  const fillBlank = (bankId: string) => {
    if (picked) return;
    const openIdx = slotBankIds.indexOf(null);
    if (openIdx === -1) return;
    setSlotBankIds(prev => prev.map((v, i) => (i === openIdx ? bankId : v)));
  };

  const clearBlank = (slotIdx: number) => {
    if (picked) return;
    setSlotBankIds(prev => prev.map((v, i) => (i === slotIdx ? null : v)));
  };

  return (
    <div className="mt-3 flex flex-col gap-4">
      <div className="rounded-2xl border-2 border-[var(--border-default)] bg-white p-4 text-[15px] leading-relaxed">
        {keyedSegments.map(({ key: segKey, item: part }) => {
          const match = /^\{\{(\d+)\}\}$/.exec(part);
          if (!match) return <Fragment key={segKey}>{part}</Fragment>;
          const idx = Number(match[1]);
          const filledWord = resolveFilledWord(picked, savedWords, slotBankIds, bankById, idx);
          const expectedWord = blanks[idx] ?? '';
          const slotCorrect = Boolean(picked && filledWord.trim().toLowerCase() === expectedWord.trim().toLowerCase());
          const slotWrong = Boolean(picked && !slotCorrect);

          return (
            <button
              key={segKey}
              type="button"
              disabled={picked !== undefined || !filledWord}
              onClick={() => clearBlank(idx)}
              className={`mx-1 inline-flex min-h-8 min-w-[78px] items-center justify-center rounded-xl border-2 border-b-4 px-2.5 py-0.5 text-sm font-bold align-baseline transition-colors ${clozeSlotClass({ slotCorrect, slotWrong, filledWord })}`}
            >
              {filledWord || `(${idx + 1})`}
              {slotWrong && <span className="ml-1.5 text-xs underline">→ {expectedWord}</span>}
            </button>
          );
        })}
      </div>

      {!picked && (
        <>
          <div>
            <p className="sub mb-2 text-xs font-bold uppercase tracking-wide">Word Bank</p>
            <div className="flex flex-wrap gap-2">
              {bank.map(item => {
                const used = usedBankIds.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={used}
                    onClick={() => fillBlank(item.id)}
                    className={`min-h-10 rounded-xl border-2 border-b-4 px-3.5 py-1.5 text-sm font-bold transition-colors ${used
                      ? 'border-[var(--border-default)] bg-[var(--bg-surface-subtle)] text-[var(--ink-muted)] opacity-50 shadow-none'
                      : 'border-[var(--border-default)] bg-white text-[var(--ink-primary)] active:translate-y-0.5'
                      }`}
                  >
                    {item.text}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            className="btn primary"
            disabled={!allFilled}
            onClick={e => {
              const filledWords = slotBankIds.map(id => (id ? (bankById.get(id) ?? '') : ''));
              const isRight = filledWords.every(
                (w, i) => w.trim().toLowerCase() === (blanks[i] ?? '').trim().toLowerCase(),
              );
              onChoose(question.id, JSON.stringify(filledWords), isRight, e.timeStamp - shownAt);
            }}
          >
            Check answer
          </button>
        </>
      )}
    </div>
  );
}

function choiceOptionClass(right: boolean, wrong: boolean, picked: boolean): string {
  if (right) return 'opt right';
  if (wrong) return 'opt picked';
  return picked ? 'opt dim' : 'opt';
}

function ChoiceQuestionBody({
  question,
  picked,
  shownAt,
  onChoose,
}: Readonly<{
  question: Question;
  picked: Round['answers'][number] | undefined;
  shownAt: number;
  onChoose: (questionId: string, optionId: string, correct: boolean, ms: number) => void;
}>) {
  const [chosen, setChosen] = useState<string[]>([]);
  const ids = (value: string) => (question.multi ? value.split(',') : [value]);
  const mine = picked ? ids(picked.optionId) : chosen;
  const choose = (optionId: string, at: number) => onChoose(question.id, optionId, optionId === question.correct, at - shownAt);
  const pick = (optionId: string, at: number) => (question.multi
    ? setChosen(c => (c.includes(optionId) ? c.filter(id => id !== optionId) : [...c, optionId]))
    : choose(optionId, at));
  // Number keys pick an option; Enter checks a select-all.
  useKeys(e => {
    if (picked) return;
    const option = question.options[Number(e.key) - 1];
    if (option) pick(option.id, e.timeStamp);
    else if (e.key === 'Enter' && question.multi && chosen.length > 0) {
      e.preventDefault(); // or the same press also taps Continue, which takes the focus next
      choose(pickId(chosen), e.timeStamp);
    }
  });

  return (
    <>
      {question.multi && <p className="sub mt-1.5 text-sm">Select all that apply</p>}
      {question.options.map((option, i) => {
        const right = Boolean(picked && ids(question.correct).includes(option.id));
        const wrong = Boolean(picked && !right && mine.includes(option.id));
        return (
          <button
            key={option.id}
            type="button"
            className={choiceOptionClass(right, wrong, Boolean(picked))}
            disabled={picked !== undefined}
            aria-pressed={question.multi && !picked ? chosen.includes(option.id) : undefined}
            onMouseDown={question.multi ? e => e.preventDefault() : undefined} // no focus, so Enter still checks
            onClick={e => pick(option.id, e.timeStamp)}
          >
            <kbd className="keycap" aria-hidden="true">{i + 1}</kbd>
            <span className="min-w-0 wrap-anywhere">{option.text}</span>
            {right && <span className="mark">{mine.includes(option.id) ? 'Right' : 'Answer'} {tick}</span>}
            {wrong && <span className="mark">Your pick</span>}
            {question.multi && !picked && chosen.includes(option.id) && <span className="mark" aria-hidden="true">Chosen</span>}
          </button>
        );
      })}
      {question.multi && !picked && (
        <button type="button" className="btn primary mt-4" disabled={chosen.length === 0} onClick={e => choose(pickId(chosen), e.timeStamp)}>Check answer</button>
      )}
    </>
  );
}

function QuestionBody({
  kind,
  question,
  picked,
  shownAt,
  onChoose,
}: Readonly<{
  kind: NonNullable<Question['type']>;
  question: Question;
  picked: Round['answers'][number] | undefined;
  shownAt: number;
  onChoose: (questionId: string, optionId: string, correct: boolean, ms: number) => void;
}>) {
  if (kind === 'structured') {
    return <StructuredQuestionBody question={question} picked={picked} shownAt={shownAt} onChoose={onChoose} />;
  }
  if (kind === 'matching') {
    return <MatchingQuestionBody question={question} picked={picked} shownAt={shownAt} onChoose={onChoose} />;
  }
  if (kind === 'cloze') {
    return <ClozeQuestionBody question={question} picked={picked} shownAt={shownAt} onChoose={onChoose} />;
  }
  return <ChoiceQuestionBody question={question} picked={picked} shownAt={shownAt} onChoose={onChoose} />;
}

export function Question({ question, chapterId, round, index, backHref, onChoose, onNext, onExit, onDiscard }: Readonly<{
  question: Question;
  chapterId?: string;
  round: Round;
  index: number;
  backHref: string;
  onChoose: (questionId: string, optionId: string, correct: boolean, ms: number) => void;
  onNext: () => void;
  onExit?: () => void;
  onDiscard?: () => void;
}>) {
  const leave = useRef<HTMLDialogElement>(null);
  const [shownAt] = useState(() => performance.now());
  const picked = round.answers.find(a => a.questionId === question.id);
  const hearts = heartsLeft(round);
  const kind = question.type ?? (question.multi ? 'multi' : 'mcq');
  const heartSlots = makeIds('heart', STAGE_HEARTS);

  return (
    <main className="quiz">
      <div className="qtop">
        <div className="bar">
          {round.answers.length > 0
            ? <button type="button" className="btn" onClick={() => leave.current?.showModal()}>Close</button>
            : <Link className="btn" href={backHref} onClick={onDiscard}>Close</Link>}
          {hearts !== null && (
            <div className="hearts" role="status">
              <span>{hearts === 1 ? '1 heart' : `${hearts} hearts`} left</span>
              {heartSlots.map((slotId, i) => (
                <span key={slotId} className={`slot${i >= hearts ? ' gone' : ''}`}><Art svg={ART.heart(false)} /><Art svg={ART.heart(true)} /></span>
              ))}
            </div>
          )}
        </div>
        <QuizProgress answered={round.answers.length} total={round.questionIds.length} streak={streak(round)} />
      </div>
      <div className="qbody">
        <h1 className="sr-only">Question {index + 1} of {round.questionIds.length}</h1>
        <p className="sub mt-2 mb-1.5" aria-hidden="true">Question {index + 1} of {round.questionIds.length}</p>
        <h2 className="whitespace-pre-line wrap-anywhere outline-none" tabIndex={-1} ref={focusOnMount}>{question.prompt}</h2>

        <QuestionBody
          kind={kind}
          question={question}
          picked={picked}
          shownAt={shownAt}
          onChoose={onChoose}
        />
      </div>
      <div aria-live="polite" className={picked ? `drawer ${picked.correct ? 'right' : 'wrong'}` : undefined}>
        {picked && (
          <div className="relative">
            <WhizStreak streak={streak(round)} />
            <div className="why wrap-anywhere">
              <b>{picked.correct ? 'Nice one.' : 'Not this one.'}</b>
              {question.explanation}
              {chapterId && <SourceLink source={question.source} />}
            </div>
            <button type="button" className="btn primary" ref={focusOnMount} onClick={onNext}>
              Continue
            </button>
          </div>
        )}
      </div>
      <Sheet dialogRef={leave} label="Leave this quiz?">
        <h2>Leave this quiz?</h2>
        <p className="sub mt-1.5">
          You&apos;re on Question {index + 1} of {round.questionIds.length}. Save your progress to finish later, or discard and reset this stage.
        </p>
        <div className="actions mt-5">
          <button type="button" className="btn primary" onClick={() => leave.current?.close()}>Keep going</button>
          <Link className="btn" href={backHref} onClick={onExit}>Save &amp; exit</Link>
          {onDiscard && (
            <Link className="btn" href={backHref} onClick={onDiscard}>Discard &amp; quit</Link>
          )}
        </div>
      </Sheet>
    </main>
  );
}

function Reviver() {
  const [watered, setWatered] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWatered(true), 2400);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="buddy">
      {watered
        ? <WhizMascot pose="celebrating" size={88} />
        : <WhizMascot pose="reviving" prop="wateringCan" plantSide="left" size={88} />}
    </div>
  );
}

function Burst({ count, radius, stars = false }: Readonly<{ count: number; radius: number; stars?: boolean }>) {
  const burstIds = makeIds('burst', count);
  return (
    <div className="burst" aria-hidden="true">
      {burstIds.map((burstId, i) => {
        const star = stars && i % 2 === 0;
        const style = {
          '--a': `${Math.round((360 / count) * i + (i % 3) * 7)}deg`,
          '--r': `${radius - (i % 3) * 16}px`,
          '--delay': `${150 + (i % 4) * 40}ms`,
          '--dur': `${760 + (i % 3) * 70}ms`,
          '--w': `${star ? 22 : 11}px`,
        } as CSSProperties;
        return star
          ? <i key={burstId} style={style} dangerouslySetInnerHTML={{ __html: ART.star() }} />
          : <i key={burstId} className="petalbit" style={style} />;
      })}
    </div>
  );
}

function resultsMasteredCopy(cueKind: ReturnType<typeof resultCue>['kind']): string {
  if (cueKind === 'mastered') return 'Your flower is fully open.';
  if (cueKind === 'revived') return 'Good to have it back.';
  return 'Every later clear adds to this stage.';
}

function resultsStatusLine(
  refused: boolean,
  saved: Saved | undefined,
  count: number,
  cueKind: ReturnType<typeof resultCue>['kind'],
): string {
  if (refused) return 'This round could not be saved, so the stage is as it was.';
  if (!saved) return '';
  const map: Record<Status, string> = {
    'not-started': '',
    learning: `One of ${MASTER_CLEARS} clears for this stage.`,
    'getting-there': count < MASTER_CLEARS ? `${count} of ${MASTER_CLEARS} clears for this stage.` : 'One more on another day masters it.',
    mastered: resultsMasteredCopy(cueKind),
    refresh: '',
  };
  return map[saved.status];
}

function Results({ round, questions, chapterId, title, backHref, status, clears, hideScores, result, review, onReview, onAgain, onLeave }: Readonly<{
  round: Round;
  questions: Question[];
  chapterId: string;
  title: string;
  backHref: string;
  status: Status;
  clears: number;
  hideScores: boolean;
  result: { saved?: Saved } | undefined;
  review: boolean;
  onReview: () => void;
  onAgain: () => void;
  onLeave: () => void;
}>) {
  const [atStart] = useState({ status, clears });
  const saved = result?.saved;
  const refused = saved === null;
  const before = saved?.before ?? atStart.status;
  const after = saved?.status ?? before;
  const cue = resultCue(round, before, after, refused, hideScores);
  const ended = cue.kind === 'ended';
  const bloomed = cue.kind === 'mastered' || cue.kind === 'revived';
  const played = useRef(false);

  useEffect(() => {
    if (played.current || !result || ended || refused) return;
    played.current = true;
    playSound(bloomed ? 'chapter-clear' : 'stage-clear');
  }, [result, ended, refused, bloomed]);

  const missed = questions.filter(q => round.answers.some(a => a.questionId === q.id && !a.correct));
  const count = saved?.clears ?? (refused ? atStart.clears : atStart.clears + 1);
  const shown = after === 'not-started' ? (refused ? 'stone' : 'learning') : after;
  const ring = shown === 'learning' || shown === 'getting-there' ? Math.min(count, MASTER_CLEARS - 1) : undefined;
  const line = resultsStatusLine(refused, saved, count, cue.kind);
  const done = <Link className={`btn${bloomed ? ' primary' : ''}`} href={backHref} onClick={onLeave}>Done</Link>;
  const next = (label: string) => (
    <button type="button" className={`btn${bloomed ? '' : ' primary'}`} disabled={!result} onClick={onAgain}>{label}</button>
  );
  const note = ended && refused ? <p className="sub mt-3 text-sm">{line}</p> : result && saved === undefined && (
    <p className="sub mt-3 text-sm" role="status">Saved on this device. It will sync when you are back online.</p>
  );
  const pad = 'px-4 pt-[calc(18px+env(safe-area-inset-top))] pb-[calc(36px+env(safe-area-inset-bottom))]';

  if (ended && review) {
    return (
      <main className={`screen flex flex-1 flex-col gap-4 ${pad}`}>
        <h1 className="outline-none" tabIndex={-1} ref={focusOnMount}>The ones you missed</h1>
        {missed.map(q => (
          <div key={q.id} className="why wrap-anywhere">
            <h2 className="mb-2 text-base whitespace-pre-line">{q.prompt}</h2>
            <p className="mb-1 font-bold">Answer: {formatQuestionAnswer(q)}</p>
            <p>{q.explanation}</p>
          </div>
        ))}
        {note}
        <div className="actions">{refused ? done : <>{next('Start a fresh set')}{done}</>}</div>
      </main>
    );
  }

  let sceneState = '';
  if (!ended && !refused) sceneState = bloomed ? 'bloom' : 'filling';
  const starIds = makeIds('star', 3);

  return (
    <main className={`screen ${pad}`}>
      <div className="card px-[18px] py-[22px] text-center">
        {cue.kind === 'all' && (
          <div className="stars" aria-hidden="true">{starIds.map(starId => <Art key={starId} svg={ART.star()} />)}</div>
        )}
        <div key={shown} className={`scene ${sceneState}`}>
          <Art svg={ended ? ART.rest() : ART.stage(shown, { id: chapterId, clears: ring, tier: count - MASTER_CLEARS })} />
          {ended && <div className="buddy"><WhizMascot pose="encouraging" prop="magnifier" size={88} /></div>}
          {cue.kind === 'mastered' && <div className="buddy"><WhizMascot pose="celebrating" prop="star" size={88} /></div>}
          {cue.kind === 'revived' && <Reviver />}
          {!ended && !refused && <Burst count={cue.kind === 'all' ? 16 : bloomed ? 14 : 8} radius={cue.kind === 'all' ? 165 : bloomed ? 160 : 120} stars={cue.kind === 'all'} />}
        </div>
        <h1 className="outline-none" tabIndex={-1} ref={focusOnMount}>{cue.title}</h1>
        <p className="sr-only" role="status">{cue.title}</p>
        {ended
          ? <p className="sub mt-1.5">Have a look at {hideScores ? 'the ones' : `the ${missed.length}`} you missed first. No rush.</p>
          : (
            <>
              {!hideScores && !refused && <p className="sub mt-1.5">{round.answers.filter(a => a.correct).length} of {round.questionIds.length} right</p>}
              <p className="sub mt-1.5">{line}</p>
              {bloomed && <p className="status">{title}: Mastered</p>}
            </>
          )}
        {note}
        <div className="actions mt-[22px]">
          {ended ? (
            <>
              <button type="button" className="btn primary" onClick={onReview}>Show me</button>
              <Link className="btn" href={backHref} onClick={onLeave}>Back to path</Link>
            </>
          ) : refused ? done : bloomed ? <>{done}{next('Keep going')}</> : <>{next('Keep going')}{done}</>}
        </div>
      </div>
    </main>
  );
}