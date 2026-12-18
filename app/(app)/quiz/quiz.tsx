'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { QuizProgress } from '@/components/quiz-progress';
import { Sheet } from '@/components/sheet';
import { SourceLink } from '@/components/source-sheet';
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

export function stored(key: string): Game | null {
  const game = outbox.read<Game>(key);
  if (!Array.isArray(game?.round?.questionIds) || !Array.isArray(game.questions)
    || !game.round.questionIds.every((id, i) => game.questions[i]?.id === id)) return null;
  if (!staleGame(game, Date.now())) return game;
  outbox.keep(key, null);
  return null;
}

export const focusOnMount = (element: HTMLElement | null) => element?.focus();

const noSubscribe = () => () => { };

export function Quiz(props: Props) {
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

function Player({ userId, chapterId, title, backHref, questions: bank, seen, stageIndex, status, clears, hideScores }: Props) {
  const key = activeKey(userId, chapterId);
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
  const [game, setGame] = useState<Game>(() => stored(key) ?? dealFresh());
  const { round } = game;
  const [gate, setGate] = useState<Entry | null>(() => {
    const own = stored(key);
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
  useStudyTime(userId, round.sessionId, over || gate ? null : index);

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
    const resuming = gate.kind === 'resume';
    const other = gate.kind === 'overwrite' ? gate.slots[0] : undefined;
    const slot = resuming ? gate.slot : other!;
    return (
      <main className="flex-1">
        <Sheet dialogRef={gateDialog} label={resuming ? 'Pick up where you left off?' : 'Replace your unfinished quiz?'}>
          <h2 className="outline-none" tabIndex={-1} ref={focusOnMount}>
            {resuming ? 'Pick up where you left off?' : 'Replace your unfinished quiz?'}
          </h2>
          <p className="sub mt-1.5">
            {resuming
              ? `You paused this stage after ${slot.answered} of ${slot.total} questions. Resume or restart from scratch.`
              : `You have an unfinished quiz${slot.title ? ` in ${slot.title}` : ''} (${slot.answered} of ${slot.total} questions). Starting this stage will discard that progress.`}
          </p>
          <div className="actions mt-5">
            {resuming ? (
              <>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    const { parked, ...kept } = game;
                    void parked;
                    gateResolved.current = true; // <-- 1. Here
                    setGame(kept);
                    gateDialog.current?.close();
                    setGate(null);
                  }}
                >
                  Resume (Question {slot.answered + 1} of {slot.total})
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    outbox.keep(key, null);
                    gateResolved.current = true; // <-- 2. Here
                    setGame(dealFresh());
                    setIndex(0);
                    gateDialog.current?.close();
                    setGate(null);
                  }}
                >
                  Restart from scratch
                </button>
                <Link className="btn" href={backHref}>Cancel</Link>
              </>
            ) : (
              <>
                <Link className="btn primary" href={`/quiz?chapter=${slot.chapterId}`}>
                  Continue {slot.title || 'unfinished quiz'}
                </Link>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    if (gate.kind === 'overwrite') {
                      gate.slots.forEach(s => outbox.keep(s.key, null));
                    }
                    outbox.keep(key, null);
                    gateResolved.current = true; // <-- 3. Here
                    setGame(dealFresh());
                    setIndex(0);
                    gateDialog.current?.close();
                    setGate(null);
                  }}
                >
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

export function Art({ svg, className = '' }: { svg: string; className?: string }) {
  return <span className={`block ${className}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}

const tick = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="12" fill="#36963B" />
    <path className="tick" pathLength="1" d="M6 12.5l4 4 8-9" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const canonicalMatching = (value: string) => value.split(',').map(s => s.trim()).filter(Boolean).sort((a, b) => a.localeCompare(b)).join(',');

export function Question({ question, chapterId, round, index, backHref, onChoose, onNext, onExit, onDiscard }: {
  question: Question;
  chapterId?: string;
  round: Round;
  index: number;
  backHref: string;
  onChoose: (questionId: string, optionId: string, correct: boolean, ms: number) => void;
  onNext: () => void;
  onExit?: () => void;
  onDiscard?: () => void;
}) {
  const leave = useRef<HTMLDialogElement>(null);
  const [shownAt] = useState(() => performance.now());
  const picked = round.answers.find(a => a.questionId === question.id);
  const hearts = heartsLeft(round);

  // MCQ / Scenario / Multi state
  const [chosen, setChosen] = useState<string[]>([]);
  const ids = (value: string) => (question.multi ? value.split(',') : [value]);
  const mine = picked ? ids(picked.optionId) : chosen;
  const choose = (optionId: string, at: number) => onChoose(question.id, optionId, optionId === question.correct, at - shownAt);

  // Structured state
  const [typedAnswer, setTypedAnswer] = useState('');
  const [rubricOpen, setRubricOpen] = useState(false);
  const [checkedPoints, setCheckedPoints] = useState<number[]>([]);

  // Matching state: maps leftId -> rightId
  const [activeLeft, setActiveLeft] = useState<string | null>(null);
  const [pairs, setPairs] = useState<Record<string, string>>({});

  // Cloze state: array of bank item IDs matching blanks length
  const blanksCount = question.blanks?.length ?? 0;
  const [slotBankIds, setSlotBankIds] = useState<(string | null)[]>(() => Array(blanksCount).fill(null));

  const kind = question.type ?? (question.multi ? 'multi' : 'mcq');

  const renderStructured = () => {
    const keyPoints = question.keyPoints ?? [];
    const marks = question.marks ?? Math.max(1, keyPoints.length);
    const savedStructured = (() => {
      if (!picked) return null;
      try {
        return JSON.parse(picked.optionId) as { text?: string; checked?: number[] };
      } catch {
        return { text: '', checked: [] };
      }
    })();
    const activeChecked = savedStructured?.checked ?? checkedPoints;
    const minPassCount = Math.ceil(keyPoints.length * STRUCTURED_PASS_RATIO);
    const showsRubric = Boolean(picked) || rubricOpen;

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
                {keyPoints.map((pt, idx) => {
                  const isChecked = activeChecked.includes(idx);
                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={picked !== undefined}
                      aria-pressed={isChecked}
                      onClick={() => {
                        setCheckedPoints(prev =>
                          prev.includes(idx) ? prev.filter(x => x !== idx) : [...prev, idx],
                        );
                      }}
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
  };

  const renderMatching = () => {
    const leftItems = question.leftItems ?? [];
    const rightItems = question.rightItems ?? [];
    const correctMap = new Map(
      question.correct.split(',').map(p => p.split(':') as [string, string]),
    );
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
      if (picked) return;
      if (!activeLeft) return;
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
              const isSelected = activeLeft === l.id;
              const isCorrect = picked && matchedRid === correctMap.get(l.id);
              const isWrong = picked && matchedRid !== correctMap.get(l.id);
              return (
                <button
                  key={l.id}
                  type="button"
                  disabled={picked !== undefined}
                  onClick={() => tapLeft(l.id)}
                  className={`flex min-h-14 flex-col justify-center gap-1 rounded-2xl border-2 border-b-4 px-3 py-2.5 text-left text-xs font-semibold transition-colors ${isCorrect
                    ? 'border-[var(--green-primary)] bg-[var(--green-tint)] text-[var(--green-ink)]'
                    : isWrong
                      ? 'border-[var(--coral-soft)] bg-[var(--coral-tint)] text-[var(--coral-ink)]'
                      : isSelected
                        ? 'border-[var(--green-primary)] bg-[var(--green-tint)] text-[var(--green-ink)]'
                        : matchedRid
                          ? 'border-[var(--green-border)] bg-[var(--green-tint)]/65 text-[var(--green-ink)]'
                          : 'border-[var(--border-default)] bg-white text-[var(--ink-primary)]'
                    }`}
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
              const isRightCorrect = picked && pairedLeft && correctMap.get(pairedLeft) === r.id;
              const isRightWrong = picked && pairedLeft && correctMap.get(pairedLeft) !== r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  disabled={picked !== undefined || (!activeLeft && !pairedLeft)}
                  onClick={() => tapRight(r.id)}
                  className={`flex min-h-14 items-center justify-between gap-1.5 rounded-2xl border-2 border-b-4 px-3 py-2.5 text-left text-xs font-semibold transition-colors ${isRightCorrect
                    ? 'border-[var(--green-primary)] bg-[var(--green-tint)] text-[var(--green-ink)]'
                    : isRightWrong
                      ? 'border-[var(--coral-soft)] bg-[var(--coral-tint)] text-[var(--coral-ink)]'
                      : pairedLeft
                        ? 'border-[var(--green-border)] bg-[var(--green-tint)]/65 text-[var(--green-ink)]'
                        : activeLeft
                          ? 'border-[var(--green-border)] bg-white text-[var(--ink-primary)]'
                          : 'border-[var(--border-default)] bg-[var(--bg-surface-subtle)] text-[var(--ink-secondary)]'
                    }`}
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
  };

  const renderCloze = () => {
    const template = question.template ?? '';
    const blanks = question.blanks ?? [];
    const bank = question.bank ?? [];
    const bankById = new Map(bank.map(b => [b.id, b.text]));
    const savedWords = (() => {
      if (!picked) return null;
      try {
        return JSON.parse(picked.optionId) as string[];
      } catch {
        return [] as string[];
      }
    })();

    const usedBankIds = new Set(slotBankIds.filter((id): id is string => id !== null));
    const segments = template.split(/(\{\{\d+\}\})/g);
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
          {segments.map((part, i) => {
            const match = part.match(/^\{\{(\d+)\}\}$/);
            if (!match) return <Fragment key={i}>{part}</Fragment>;
            const idx = Number(match[1]);
            const filledWord = picked
              ? (savedWords?.[idx] ?? '')
              : slotBankIds[idx]
                ? (bankById.get(slotBankIds[idx]!) ?? '')
                : '';
            const expectedWord = blanks[idx] ?? '';
            const slotCorrect = picked && filledWord.trim().toLowerCase() === expectedWord.trim().toLowerCase();
            const slotWrong = picked && !slotCorrect;

            return (
              <button
                key={i}
                type="button"
                disabled={picked !== undefined || !filledWord}
                onClick={() => clearBlank(idx)}
                className={`mx-1 inline-flex min-h-8 min-w-[78px] items-center justify-center rounded-xl border-2 border-b-4 px-2.5 py-0.5 text-sm font-bold align-baseline transition-colors ${slotCorrect
                  ? 'border-[var(--green-primary)] bg-[var(--green-tint)] text-[var(--green-ink)]'
                  : slotWrong
                    ? 'border-[var(--coral-soft)] bg-[var(--coral-tint)] text-[var(--coral-ink)]'
                    : filledWord
                      ? 'border-[var(--green-border)] bg-[var(--green-tint)] text-[var(--green-ink)]'
                      : 'border-dashed border-[var(--border-lip)] bg-[var(--bg-surface-subtle)] text-[var(--ink-muted)]'
                  }`}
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
  };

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
              {Array.from({ length: STAGE_HEARTS }, (_, i) => (
                <span key={i} className={`slot${i >= hearts ? ' gone' : ''}`}><Art svg={ART.heart(false)} /><Art svg={ART.heart(true)} /></span>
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

        {kind === 'structured' ? (
          renderStructured()
        ) : kind === 'matching' ? (
          renderMatching()
        ) : kind === 'cloze' ? (
          renderCloze()
        ) : (
          <>
            {question.multi && <p className="sub mt-1.5 text-sm">Select all that apply</p>}
            {question.options.map(option => {
              const right = picked && ids(question.correct).includes(option.id);
              const wrong = picked && !right && mine.includes(option.id);
              return (
                <button
                  key={option.id}
                  type="button"
                  className={`opt${right ? ' right' : wrong ? ' picked' : picked ? ' dim' : ''}`}
                  disabled={picked !== undefined}
                  aria-pressed={question.multi && !picked ? chosen.includes(option.id) : undefined}
                  onClick={e => (question.multi
                    ? setChosen(c => (c.includes(option.id) ? c.filter(id => id !== option.id) : [...c, option.id]))
                    : choose(option.id, e.timeStamp))}
                >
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
        )}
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

function Burst({ count, radius, stars = false }: { count: number; radius: number; stars?: boolean }) {
  return (
    <div className="burst" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const star = stars && i % 2 === 0;
        const style = {
          '--a': `${Math.round((360 / count) * i + (i % 3) * 7)}deg`,
          '--r': `${radius - (i % 3) * 16}px`,
          '--delay': `${150 + (i % 4) * 40}ms`,
          '--dur': `${760 + (i % 3) * 70}ms`,
          '--w': `${star ? 22 : 11}px`,
        } as CSSProperties;
        return star
          ? <i key={i} style={style} dangerouslySetInnerHTML={{ __html: ART.star() }} />
          : <i key={i} className="petalbit" style={style} />;
      })}
    </div>
  );
}

function Results({ round, questions, chapterId, title, backHref, status, clears, hideScores, result, review, onReview, onAgain, onLeave }: {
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
}) {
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
  const line = refused ? 'This round could not be saved, so the stage is as it was.' : !saved ? '' : {
    'not-started': '',
    learning: `One of ${MASTER_CLEARS} clears for this stage.`,
    'getting-there': count < MASTER_CLEARS ? `${count} of ${MASTER_CLEARS} clears for this stage.` : 'One more on another day masters it.',
    mastered: cue.kind === 'mastered' ? 'Your flower is fully open.' : cue.kind === 'revived' ? 'Good to have it back.' : 'Every later clear adds to this stage.',
    refresh: '',
  }[saved.status];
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

  return (
    <main className={`screen ${pad}`}>
      <div className="card px-[18px] py-[22px] text-center">
        {cue.kind === 'all' && (
          <div className="stars" aria-hidden="true">{[0, 1, 2].map(i => <Art key={i} svg={ART.star()} />)}</div>
        )}
        <div key={shown} className={`scene ${ended || refused ? '' : bloomed ? 'bloom' : 'filling'}`}>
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