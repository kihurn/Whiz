'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { QuizProgress } from '@/components/quiz-progress';
import { Sheet } from '@/components/sheet';
import { SourceLink } from '@/components/source-sheet';
import { WhizMascot } from '@/components/whiz-mascot';
import { WhizStreak } from '@/components/whiz-streak';
import { ART } from '@/lib/art';
import { MASTER_CLEARS, type Status } from '@/lib/progress';
import { activeKey, staleGame } from '@/lib/quiz-outbox';
import { entry, savedSlots, type Entry } from '@/lib/quiz-slot';
import { STAGE_HEARTS, answer, answerText, heartsLeft, newRound, outcome, pickId, resultCue, streak, type Round } from '@/lib/round';
import type { QuestionSource } from '@/lib/notes-view';
import { arrange, shuffleOptions, type Difficulty } from '@/lib/selection';
import { outbox } from '../quiz-sync';
import { useStudyTime } from '../use-study-time';
import type { Finished, saveQuiz } from './actions';

export type Question = {
  id: string;
  prompt: string;
  options: { id: string; text: string }[];
  correct: string;
  explanation: string | null;
  multi?: boolean; // select all that apply: `correct` is the right ids joined by commas
  difficulty?: Difficulty;
  /** Where in the lecture notes the answer is explained. The link stays hidden without it. */
  source?: QuestionSource | null;
};
type Saved = Awaited<ReturnType<typeof saveQuiz>>;
// A round with its own questions, so a reload shows the same ones in the same order.
// `saved` is what the server said: undefined until it answers, null if it refused the round.
// `title` names the stage in the prompt another stage shows. `parked`: she saved and exited, so opening it asks.
// `left`: she left Results before the save settled (see staleGame).
type Game = { round: Round; questions: Question[]; startedAt: number; finishedAt?: number; saved?: Saved; title?: string; parked?: boolean; left?: boolean };
type Props = {
  userId: string;
  chapterId: string;
  title: string;
  backHref: string;
  questions: Question[];
  status: Status;
  clears: number;
  hideScores: boolean;
};

function deal(questions: Question[], title: string): Game {
  const sessionId = crypto.randomUUID();
  return { round: newRound(sessionId, questions.map(q => q.id), STAGE_HEARTS), questions: shuffleOptions(questions, sessionId), startedAt: Date.now(), title };
}

// The same questions again, in another order, for when the server cannot give a new set.
const reshuffled = (questions: Question[]) => arrange(questions);

// The game a reload resumes: mid-round, or a finished one still showing its results.
export function stored(key: string): Game | null {
  const game = outbox.read<Game>(key);
  if (!Array.isArray(game?.round?.questionIds) || !Array.isArray(game.questions)
    || !game.round.questionIds.every((id, i) => game.questions[i]?.id === id)) return null;
  if (!staleGame(game, Date.now())) return game;
  outbox.keep(key, null); // left long ago: do not show old Results again
  return null;
}

// Outside the component, so each focuses once, when its element appears.
export const focusOnMount = (element: HTMLElement | null) => element?.focus();

const noSubscribe = () => () => {};

export function Quiz(props: Props) {
  // The stored round is only known in the browser, so nothing of the round is rendered on the server.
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

function Player({ userId, chapterId, title, backHref, questions, status, clears, hideScores }: Props) {
  const key = activeKey(userId, chapterId);
  const [game, setGame] = useState<Game>(() => stored(key) ?? deal(questions, title));
  const { round } = game;
  // One saved quiz per learner. Asked once on opening: pick up a saved one of this stage, or replace another stage's.
  const [gate, setGate] = useState<Entry | null>(() => {
    const own = stored(key);
    if (own && outcome(own.round) !== 'playing') return null; // Results waiting for a reload
    const found = entry(savedSlots(localStorage, userId), chapterId);
    return found.kind === 'resume' || found.kind === 'overwrite' ? found : null;
  });
  // The question on screen. It moves on the tap, not on the answer.
  const [index, setIndex] = useState(round.answers.length);
  const [review, setReview] = useState(false);
  const done = outcome(round) !== 'playing';
  const over = done && index >= round.answers.length;
  useStudyTime(userId, round.sessionId, over || gate ? null : index);

  // What the shared outbox heard about this round, or what a reload found stored with it.
  const heard = useSyncExternalStore(outbox.subscribe, () => outbox.result(round.sessionId) as { saved?: Saved } | undefined, () => undefined);
  const result = heard?.saved !== undefined || game.saved === undefined ? heard : { saved: game.saved };

  // The game is kept while it is played. A finished one stays, with its save marked on it, until she leaves Results.
  useEffect(() => {
    if (!done) outbox.keep(key, game);
  }, [key, game, done]);

  // A finished round goes to the outbox, which the layout also empties on every page and on reconnect.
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
    const next = answer(round, { questionId, optionId, correct, ms });
    if (next !== round) setGame({ ...game, round: next, finishedAt: outcome(next) === 'playing' ? undefined : Date.now() });
  };

  // Leaving Results with the save settled lets the game go. Unsettled, it stays, so nothing she was shown is lost.
  const leave = () => {
    if (result?.saved !== undefined) outbox.keep(key, null);
    else outbox.keep(key, { ...game, left: true }); // its save settles later, and the game goes with it
  };

  // A reload asks the server for a set that knows about this round. Without that answer, deal from here.
  const again = () => {
    if (navigator.onLine && result?.saved) {
      leave();
      return location.reload();
    }
    setGame(deal(reshuffled(game.questions), title));
    setIndex(0);
    setReview(false);
  };

  if (gate) {
    const resuming = gate.kind === 'resume';
    const other = gate.kind === 'overwrite' ? gate.slots[0] : undefined;
    const slot = resuming ? gate.slot : other!;
    return (
      <main className="screen flex flex-1 flex-col justify-center gap-4 px-4 py-6">
        <div className="card px-[18px] py-[22px] text-center">
          <h1 className="outline-none" tabIndex={-1} ref={focusOnMount}>{resuming ? 'Pick up where you left off?' : 'Start this stage?'}</h1>
          <p className="sub mt-2">
            {resuming
              ? `You saved this lesson after ${slot.answered} of ${slot.total} questions.`
              : `You have a saved lesson${slot.title ? ` in ${slot.title}` : ''}, ${slot.answered} of ${slot.total} questions in. Starting this stage will replace it.`}
          </p>
          <div className="actions mt-[22px]">
            {resuming ? (
              <>
                <button type="button" className="btn primary" onClick={() => { const { parked, ...kept } = game; void parked; setGame(kept); setGate(null); }}>
                  Resume (Question {slot.answered + 1} of {slot.total})
                </button>
                <button type="button" className="btn" onClick={() => { setGame(deal(questions, title)); setIndex(0); setGate(null); }}>Start new</button>
              </>
            ) : (
              <>
                <Link className="btn primary" href={`/quiz?chapter=${slot.chapterId}`}>Back to my saved lesson</Link>
                <button type="button" className="btn" onClick={() => { if (gate.kind === 'overwrite') gate.slots.forEach(s => outbox.keep(s.key, null)); setGate(null); }}>Start this stage instead</button>
              </>
            )}
          </div>
        </div>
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

export function Question({ question, chapterId, round, index, backHref, onChoose, onNext, onExit }: {
  question: Question;
  chapterId?: string; // a stage quiz; a test has none, so it shows no notes link
  round: Round;
  index: number;
  backHref: string;
  onChoose: (questionId: string, optionId: string, correct: boolean, ms: number) => void;
  onNext: () => void;
  // Set for a stage quiz: leaving after an answer then asks first and saves the round for later.
  onExit?: () => void;
}) {
  const leave = useRef<HTMLDialogElement>(null); // a native dialog: focus trap, Escape and focus back on Close come with it
  const [shownAt] = useState(() => performance.now());
  const picked = round.answers.find(a => a.questionId === question.id);
  const hearts = heartsLeft(round); // null in a test
  const [chosen, setChosen] = useState<string[]>([]); // a select-all question before it is checked
  const ids = (value: string) => (question.multi ? value.split(',') : [value]);
  const mine = picked ? ids(picked.optionId) : chosen;
  // `at` is the tap's event time, on the same clock as performance.now().
  const choose = (optionId: string, at: number) => onChoose(question.id, optionId, optionId === question.correct, at - shownAt);

  return (
    <main className="quiz">
      <div className="qtop">
        <div className="bar">
          {onExit && round.answers.length > 0
            ? <button type="button" className="btn" onClick={() => leave.current?.showModal()}>Close</button>
            : <Link className="btn" href={backHref}>Close</Link>}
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
      {/* Remounted per question (the parent keys it), so each one fades in. */}
      <div className="qbody">
        <h1 className="sr-only">Question {index + 1} of {round.questionIds.length}</h1>
        <p className="sub mt-2 mb-1.5" aria-hidden="true">Question {index + 1} of {round.questionIds.length}</p>
        <h2 className="whitespace-pre-line wrap-anywhere outline-none" tabIndex={-1} ref={focusOnMount}>{question.prompt}</h2>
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
      </div>
      <div aria-live="polite" className={picked ? `drawer ${picked.correct ? 'right' : 'wrong'}` : undefined}>
        {picked && (
          // Relative with nothing clipped: room for a moment drawn above the banner.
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
      <Sheet dialogRef={leave} label="Leave this lesson?">
        <h2>Leave this lesson?</h2>
        <p className="sub mt-1.5">Your progress on this stage will be saved</p>
        <div className="actions mt-5">
          <button type="button" className="btn primary" onClick={() => leave.current?.close()}>Keep learning</button>
          <Link className="btn" href={backHref} onClick={onExit}>Save &amp; exit</Link>
        </div>
      </Sheet>
    </main>
  );
}

// Waters the plant on its left, then gives one celebrating hop.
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

// Petals, and stars for a perfect round, flying out once. Unseen when motion is reduced.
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
  // What the page loaded with, until the save answers: saving refreshes the page's own props.
  const [atStart] = useState({ status, clears });
  const saved = result?.saved;
  // The server refused the round: it counts for nothing, so the stage stays as it was.
  const refused = saved === null;
  const before = saved?.before ?? atStart.status;
  const after = saved?.status ?? before;
  const cue = resultCue(round, before, after, refused, hideScores);
  const ended = cue.kind === 'ended';
  const bloomed = cue.kind === 'mastered' || cue.kind === 'revived';
  const missed = questions.filter(q => round.answers.some(a => a.questionId === q.id && !a.correct));
  const count = saved?.clears ?? (refused ? atStart.clears : atStart.clears + 1);
  const shown = after === 'not-started' ? (refused ? 'stone' : 'learning') : after;
  const ring = shown === 'learning' || shown === 'getting-there' ? Math.min(count, MASTER_CLEARS - 1) : undefined;
  // Until the save answers, the stage status is not known, so say nothing about it.
  const line = refused ? 'This round could not be saved, so the stage is as it was.' : !saved ? '' : {
    'not-started': '',
    learning: `One of ${MASTER_CLEARS} clears for this stage.`,
    'getting-there': count < MASTER_CLEARS ? `${count} of ${MASTER_CLEARS} clears for this stage.` : 'One more on another day masters it.',
    mastered: cue.kind === 'mastered' ? 'Your flower is fully open.' : cue.kind === 'revived' ? 'Good to have it back.' : 'Every later clear adds to this stage.',
    refresh: '',
  }[saved.status];
  const done = <Link className={`btn${bloomed ? ' primary' : ''}`} href={backHref} onClick={onLeave}>Done</Link>;
  // Waits for the save to answer, so the next set knows about this round.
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
            <p className="mb-1 font-bold">Answer: {answerText(q.options, q.correct, q.multi)}</p>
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
        {/* Keyed so the plant plays its change when the save brings it. */}
        <div key={shown} className={`scene ${ended || refused ? '' : bloomed ? 'bloom' : 'filling'}`}>
          <Art svg={ended ? ART.rest() : ART.stage(shown, { id: chapterId, clears: ring, tier: count - MASTER_CLEARS })} />
          {ended && <div className="buddy"><WhizMascot pose="encouraging" prop="magnifier" size={88} /></div>}
          {cue.kind === 'mastered' && <div className="buddy"><WhizMascot pose="celebrating" prop="star" size={88} /></div>}
          {cue.kind === 'revived' && <Reviver />}
          {!ended && !refused && <Burst count={cue.kind === 'all' ? 16 : bloomed ? 14 : 8} radius={cue.kind === 'all' ? 165 : bloomed ? 160 : 120} stars={cue.kind === 'all'} />}
        </div>
        <h1 className="outline-none" tabIndex={-1} ref={focusOnMount}>{cue.title}</h1>
        {/* Speaks the new label when the save turns a clear into mastery. */}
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
