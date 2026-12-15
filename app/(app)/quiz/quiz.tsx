'use client';

import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { QuizProgress } from '@/components/quiz-progress';
import { WhizMascot } from '@/components/whiz-mascot';
import { WhizStreak } from '@/components/whiz-streak';
import { ART } from '@/lib/art';
import { MASTER_CLEARS, type Status } from '@/lib/progress';
import { STAGE_HEARTS, answer, heartsLeft, newRound, outcome, resultCue, streak, type Round } from '@/lib/round';
import { useStudyTime } from '../use-study-time';
import type { Finished, saveQuiz } from './actions';

type Question = {
  id: string;
  prompt: string;
  options: { id: string; text: string }[];
  correct: string;
  explanation: string | null;
};
// A round with its own questions, so a reload shows the same ones in the same order.
type Game = { round: Round; questions: Question[]; startedAt: number };
type Saved = Awaited<ReturnType<typeof saveQuiz>>;
type Props = {
  userId: string;
  chapterId: string;
  title: string;
  backHref: string;
  questions: Question[];
  status: Status;
  clears: number;
  hideScores: boolean;
  save: typeof saveQuiz;
};

// The round being played, one per chapter.
const activeKey = (userId: string, chapterId: string) => `quiz:${userId}:${chapterId}`;
// Finished rounds waiting to reach the server, one per round, so a new round never overwrites one.
const outbox = (userId: string) => `quiz-save:${userId}:`;

// Finished rounds still here when storage is blocked or full.
const unstored = new Map<string, Finished>();
const sending = new Map<string, Promise<Saved>>();

function keep(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error(error); // storage blocked or full: the round still plays
  }
}

function waiting(userId: string): string[] {
  const keys = new Set(unstored.keys());
  try {
    for (const key of Object.keys(localStorage)) keys.add(key);
  } catch {}
  return [...keys].filter(key => key.startsWith(outbox(userId)));
}

// One request per round at a time. The entry goes once the server has answered.
function send(key: string, save: Props['save']): Promise<Saved> {
  let request = sending.get(key);
  if (!request) {
    request = (async () => {
      const saved = await save(unstored.get(key) ?? JSON.parse(localStorage.getItem(key)!));
      unstored.delete(key);
      keep(key, null);
      return saved;
    })().finally(() => sending.delete(key));
    sending.set(key, request);
  }
  return request;
}

function deal(questions: Question[]): Game {
  return { round: newRound(crypto.randomUUID(), questions.map(q => q.id), STAGE_HEARTS), questions, startedAt: Date.now() };
}

function stored(key: string): Game | null {
  try {
    const game = JSON.parse(localStorage.getItem(key) ?? 'null') as Game | null;
    return game && outcome(game.round) === 'playing' && game.round.questionIds.every((id, i) => game.questions[i].id === id) ? game : null;
  } catch {
    return null;
  }
}

// Outside the component, so each focuses once, when its element appears.
const focusOnMount = (element: HTMLElement | null) => element?.focus();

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

function Player({ userId, chapterId, title, backHref, questions, status, clears, hideScores, save }: Props) {
  const key = activeKey(userId, chapterId);
  const [game, setGame] = useState<Game>(() => stored(key) ?? deal(questions));
  const { round } = game;
  // The question on screen. It moves on the tap, not on the answer.
  const [index, setIndex] = useState(round.answers.length);
  const [review, setReview] = useState(false);
  // What the save of this round said. No `saved` field means it did not get through.
  const [sent, setSent] = useState<{ id: string; saved?: Saved }>();
  const done = outcome(round) !== 'playing';
  const over = done && index >= round.answers.length;
  useStudyTime(userId, round.sessionId, over ? null : index);

  // Kept while it is played. A finished round lives on in the outbox until the server has it.
  useEffect(() => {
    keep(key, done ? null : game);
  }, [key, game, done]);

  // Sends what is waiting: on load, when this round finishes, and on reconnect.
  useEffect(() => {
    const sync = () => {
      for (const item of waiting(userId)) {
        const id = item.slice(outbox(userId).length);
        const current = id === round.sessionId;
        send(item, save)
          .then(saved => { if (current) setSent({ id, saved }); })
          .catch(error => {
            if (current) setSent({ id });
            console.error(error);
          });
      }
    };
    sync();
    window.addEventListener('online', sync);
    return () => window.removeEventListener('online', sync);
  }, [userId, round.sessionId, done, save]);

  const choose = (questionId: string, optionId: string, correct: boolean, ms: number) => {
    const next = answer(round, { questionId, optionId, correct, ms });
    if (next === round) return;
    if (outcome(next) !== 'playing') {
      const finished: Finished = {
        sessionId: next.sessionId,
        chapterId,
        startedAt: game.startedAt,
        questionIds: next.questionIds,
        picks: next.answers.map(a => ({ questionId: a.questionId, optionId: a.optionId, ms: a.ms })),
      };
      // Put there before the effects run, so the sender finds it.
      unstored.set(outbox(userId) + next.sessionId, finished);
      keep(outbox(userId) + next.sessionId, finished);
    }
    setGame({ ...game, round: next });
  };

  // A reload asks the server for a set that knows about this round. Offline, replay the set in hand.
  const again = () => {
    if (navigator.onLine) return location.reload();
    setGame(deal(game.questions));
    setIndex(0);
    setReview(false);
  };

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
        sent={sent?.id === round.sessionId ? sent : undefined}
        review={review}
        onReview={() => setReview(true)}
        onAgain={again}
      />
    );
  }

  return (
    <Question
      key={game.questions[index].id}
      question={game.questions[index]}
      round={round}
      index={index}
      backHref={backHref}
      onChoose={choose}
      onNext={() => setIndex(index + 1)}
    />
  );
}

function Art({ svg, className = '' }: { svg: string; className?: string }) {
  return <span className={`block ${className}`} dangerouslySetInnerHTML={{ __html: svg }} />;
}

const tick = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="12" fill="#36963B" />
    <path className="tick" pathLength="1" d="M6 12.5l4 4 8-9" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

function Question({ question, round, index, backHref, onChoose, onNext }: {
  question: Question;
  round: Round;
  index: number;
  backHref: string;
  onChoose: (questionId: string, optionId: string, correct: boolean, ms: number) => void;
  onNext: () => void;
}) {
  const [shownAt] = useState(() => performance.now());
  const picked = round.answers.find(a => a.questionId === question.id);
  const hearts = heartsLeft(round)!;

  return (
    <main className="quiz">
      <div className="flex-1 px-4 pt-[calc(14px+env(safe-area-inset-top))] pb-5">
        <div className="bar">
          <Link className="btn" href={backHref}>Close</Link>
          <div className="hearts" role="status">
            <span>{hearts === 1 ? '1 heart' : `${hearts} hearts`} left</span>
            {Array.from({ length: STAGE_HEARTS }, (_, i) => (
              <span key={i} className={`slot${i >= hearts ? ' gone' : ''}`}><Art svg={ART.heart(false)} /><Art svg={ART.heart(true)} /></span>
            ))}
          </div>
        </div>
        <QuizProgress answered={round.answers.length} total={round.questionIds.length} streak={streak(round)} />
        <p className="sub mt-2 mb-1.5">Question {index + 1} of {round.questionIds.length}</p>
        <h2 className="whitespace-pre-line wrap-anywhere outline-none" tabIndex={-1} ref={focusOnMount}>{question.prompt}</h2>
        {question.options.map(option => {
          const right = picked && option.id === question.correct;
          const wrong = picked && !picked.correct && option.id === picked.optionId;
          return (
            <button
              key={option.id}
              type="button"
              className={`opt${right ? ' right' : wrong ? ' picked' : picked ? ' dim' : ''}`}
              disabled={picked !== undefined}
              onClick={() => onChoose(question.id, option.id, option.id === question.correct, performance.now() - shownAt)}
            >
              <span className="min-w-0 wrap-anywhere">{option.text}</span>
              {right && <span className="mark">{picked.correct ? 'Right' : 'Answer'} {tick}</span>}
              {wrong && <span className="mark">Your pick</span>}
            </button>
          );
        })}
      </div>
      <div aria-live="polite" className={picked ? 'drawer' : undefined}>
        {picked && (
          // Relative with nothing clipped: room for a moment drawn above the banner.
          <div className="relative">
            <WhizStreak streak={streak(round)} />
            <div className="why wrap-anywhere">
              <b>{picked.correct ? 'Nice one.' : 'Not this one.'}</b>
              {question.explanation}
            </div>
            <button type="button" className="btn primary" ref={focusOnMount} onClick={onNext}>
              {outcome(round) === 'playing' ? 'Next question' : 'Continue'}
            </button>
          </div>
        )}
      </div>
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

function Results({ round, questions, chapterId, title, backHref, status, clears, hideScores, sent, review, onReview, onAgain }: {
  round: Round;
  questions: Question[];
  chapterId: string;
  title: string;
  backHref: string;
  status: Status;
  clears: number;
  hideScores: boolean;
  sent: { saved?: Saved } | undefined;
  review: boolean;
  onReview: () => void;
  onAgain: () => void;
}) {
  // What the page loaded with, until the save answers: saving refreshes the page's own props.
  const [atStart] = useState({ status, clears });
  const saved = sent?.saved;
  const before = saved?.before ?? atStart.status;
  const after = saved?.status ?? before;
  const cue = resultCue(round, before, after);
  const ended = cue.kind === 'ended';
  const bloomed = cue.kind === 'mastered' || cue.kind === 'revived';
  const missed = questions.filter(q => round.answers.some(a => a.questionId === q.id && !a.correct));
  const count = saved?.clears ?? atStart.clears + 1;
  const shown = after === 'not-started' ? 'learning' : after;
  const ring = shown === 'learning' || shown === 'getting-there' ? Math.min(count, MASTER_CLEARS - 1) : undefined;
  // Until the save answers, the stage status is not known, so say nothing about it.
  const line = !saved ? '' : {
    'not-started': '',
    learning: `One of ${MASTER_CLEARS} clears for this stage.`,
    'getting-there': count < MASTER_CLEARS ? `${count} of ${MASTER_CLEARS} clears for this stage.` : 'One more on another day masters it.',
    mastered: cue.kind === 'mastered' ? 'Your flower is fully open.' : cue.kind === 'revived' ? 'Good to have it back.' : 'Every later clear adds to this stage.',
    refresh: '',
  }[saved.status];
  const done = <Link className={`btn${bloomed ? ' primary' : ''}`} href={backHref}>Done</Link>;
  // Waits for the save to answer, so the next set knows about this round.
  const next = (label: string) => (
    <button type="button" className={`btn${bloomed ? '' : ' primary'}`} disabled={!sent} onClick={onAgain}>{label}</button>
  );
  const note = sent && sent.saved === undefined && (
    <p className="sub mt-3 text-sm" role="status">Saved on this device. It will sync when you are back online.</p>
  );
  const pad = 'px-4 pt-[calc(18px+env(safe-area-inset-top))] pb-[calc(36px+env(safe-area-inset-bottom))]';

  if (ended && review) {
    return (
      <main className={`flex flex-1 flex-col gap-4 ${pad}`}>
        <h1 className="outline-none" tabIndex={-1} ref={focusOnMount}>The ones you missed</h1>
        {missed.map(q => (
          <div key={q.id} className="why wrap-anywhere">
            <h2 className="mb-2 text-base whitespace-pre-line">{q.prompt}</h2>
            <p className="mb-1 font-bold">Answer: {q.options.find(o => o.id === q.correct)?.text}</p>
            <p>{q.explanation}</p>
          </div>
        ))}
        {note}
        <div className="actions">{next('Start a fresh set')}{done}</div>
      </main>
    );
  }

  return (
    <main className={pad}>
      <div className="card px-[18px] py-[22px] text-center">
        {cue.kind === 'all' && (
          <div className="stars" aria-hidden="true">{[0, 1, 2].map(i => <Art key={i} svg={ART.star()} />)}</div>
        )}
        {/* Keyed so the plant plays its change when the save brings it. */}
        <div key={shown} className={`scene ${ended ? '' : bloomed ? 'bloom' : 'filling'}`}>
          <Art svg={ended ? ART.rest() : ART.stage(shown, { id: chapterId, clears: ring, tier: count - MASTER_CLEARS })} />
          {ended && <div className="buddy"><WhizMascot pose="encouraging" prop="magnifier" size={88} /></div>}
          {cue.kind === 'mastered' && <div className="buddy"><WhizMascot pose="celebrating" prop="star" size={88} /></div>}
          {cue.kind === 'revived' && <Reviver />}
          {!ended && <Burst count={cue.kind === 'all' ? 16 : bloomed ? 14 : 8} radius={cue.kind === 'all' ? 165 : bloomed ? 160 : 120} stars={cue.kind === 'all'} />}
        </div>
        <h1 className="outline-none" tabIndex={-1} ref={focusOnMount}>{cue.title}</h1>
        {/* Speaks the new label when the save turns a clear into mastery. */}
        <p className="sr-only" role="status">{cue.title}</p>
        {ended
          ? <p className="sub mt-1.5">Have a look at the {missed.length} you missed first. No rush.</p>
          : (
            <>
              {!hideScores && <p className="sub mt-1.5">{round.answers.filter(a => a.correct).length} of {round.questionIds.length} right</p>}
              <p className="sub mt-1.5">{line}</p>
              {bloomed && <p className="status">{title}: Mastered</p>}
            </>
          )}
        {note}
        <div className="actions mt-[22px]">
          {ended ? (
            <>
              <button type="button" className="btn primary" onClick={onReview}>Show me</button>
              <Link className="btn" href={backHref}>Back to path</Link>
            </>
          ) : bloomed ? <>{done}{next('Keep going')}</> : <>{next('Keep going')}{done}</>}
        </div>
      </div>
    </main>
  );
}
