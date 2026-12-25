'use client';

import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ART } from '@/lib/art';
import { PASS, answer, newRound, outcome, testScore, type Round } from '@/lib/round';
import { activeKey } from '@/lib/quiz-outbox';
import { arrange, shuffleOptions } from '@/lib/selection';
import { scoreLabel, topicVerdicts } from '@/lib/test-block';
import { Art, focusOnMount, Question, stored, type Question as Q } from '../quiz/quiz';
import { outbox, testSlot } from '../quiz-sync';
import { useStudyTime } from '../use-study-time';
import type { FinishedTest } from './actions';

type Game = { round: Round; questions: Q[]; startedAt: number; finishedAt?: number; left?: boolean; saved?: { saved: true } | null };
type Props = {
  userId: string;
  subjectId: string;
  block: number | null;
  title: string;
  backHref: string;
  questions: Q[];
  topics: { id: string; title: string }[];
  chapterOf: Record<string, string>;
  history: { sessionId: string; score: number }[];
  hideScores: boolean;
};

const deal = (questions: Q[]): Game => {
  const sessionId = crypto.randomUUID();
  return { round: newRound(sessionId, questions.map(q => q.id), null), questions: shuffleOptions(questions, sessionId), startedAt: Date.now() };
};
const noSubscribe = () => () => { };

export function TestPlayer(props: Props) {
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

function Player({ userId, subjectId, block, title, backHref, questions, topics, chapterOf, history, hideScores }: Props) {
  const key = activeKey(userId, testSlot(subjectId, block));
  const [game, setGame] = useState<Game>(() => (stored(key, id => id in chapterOf) as Game | null) ?? deal(questions));
  const { round } = game;
  const [index, setIndex] = useState(round.answers.length);
  const done = outcome(round) === 'done';
  const over = done && index >= round.answers.length;
  useStudyTime(userId, round.sessionId, over ? null : index);

  const heard = useSyncExternalStore(outbox.subscribe, () => outbox.result(round.sessionId) as { saved?: Game['saved'] } | undefined, () => undefined);
  const result = heard?.saved !== undefined || game.saved === undefined ? heard : { saved: game.saved };

  useEffect(() => {
    if (!done) {
      if (round.answers.length > 0) {
        outbox.keep(key, game);
      } else {
        outbox.keep(key, null);
      }
    }
  }, [key, game, done, round.answers.length]);

  useEffect(() => {
    if (done || round.answers.length === 0) return;
    const warnUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', warnUnload);
    return () => window.removeEventListener('beforeunload', warnUnload);
  }, [done, round.answers.length]);

  useEffect(() => {
    if (!done || game.saved !== undefined || outbox.result(round.sessionId)?.saved !== undefined) return;
    outbox.keep(key, game);
    outbox.put(userId, {
      sessionId: round.sessionId,
      subjectId,
      block,
      startedAt: game.startedAt,
      finishedAt: game.finishedAt,
      questionIds: round.questionIds,
      picks: round.answers.map(a => ({ questionId: a.questionId, optionId: a.optionId, ms: a.ms })),
    } satisfies FinishedTest);
    void outbox.sync(userId);
  }, [userId, subjectId, block, key, game, round, done]);

  const choose = (questionId: string, optionId: string, correct: boolean, ms: number) => {
    const next = answer(round, { questionId, optionId, correct, ms });
    if (next !== round) setGame({ ...game, round: next, finishedAt: outcome(next) === 'playing' ? undefined : Date.now() });
  };
  const leave = () => {
    if (result?.saved !== undefined) outbox.keep(key, null);
    else outbox.keep(key, { ...game, left: true });
  };
  const again = () => {
    if (navigator.onLine && result?.saved !== undefined) { // refused too: its questions are out of date
      leave();
      return location.reload();
    }
    outbox.keep(key, null);
    setGame(deal(arrange(game.questions)));
    setIndex(0);
  };

  if (over) {
    return (
      <Results
        round={round}
        title={title}
        isFinal={block === null}
        backHref={backHref}
        topics={topics}
        chapterOf={chapterOf}
        history={history.filter(h => h.sessionId !== round.sessionId)}
        hideScores={hideScores}
        result={result}
        onAgain={again}
        onLeave={leave}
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
      onExit={() => outbox.keep(key, game)}
      onDiscard={() => outbox.keep(key, null)}
    />
  );
}

function Results({ round, title, isFinal, backHref, topics, chapterOf, history, hideScores, result, onAgain, onLeave }: {
  round: Round;
  title: string;
  isFinal: boolean;
  backHref: string;
  topics: Props['topics'];
  chapterOf: Props['chapterOf'];
  history: Props['history'];
  hideScores: boolean;
  result: { saved?: Game['saved'] } | undefined;
  onAgain: () => void;
  onLeave: () => void;
}) {
  const score = testScore(round);
  const passed = score >= PASS;
  const saved = result?.saved;
  const refused = saved === null;
  const name = new Map(topics.map(t => [t.id, t.title]));
  const verdicts = topicVerdicts(topics.map(t => t.id), round.answers, new Map(Object.entries(chapterOf)));
  const revisit = verdicts.filter(v => !v.solid);
  const solid = verdicts.filter(v => v.solid);
  const trend = [...history.map(h => h.score), score];
  const right = round.answers.filter(a => a.correct).length;
  const pad = 'px-4 pt-[calc(18px+env(safe-area-inset-top))] pb-[calc(36px+env(safe-area-inset-bottom))]';
  const list = (items: typeof verdicts) => (
    <ul className="mt-2 flex flex-col gap-1.5 text-left">
      {items.map(v => (
        <li key={v.chapterId} className="wrap-anywhere">
          <b>{name.get(v.chapterId)}</b>{!hideScores && <span className="sub"> · {v.right} of {v.total} right</span>}
        </li>
      ))}
    </ul>
  );

  return (
    <main className={`screen ${pad}`}>
      <div className="card px-[18px] py-[22px] text-center">
        <div className="scene"><Art svg={isFinal ? ART.final() : ART.test()} /></div>
        <h1 className="outline-none" tabIndex={-1} ref={focusOnMount}>
          {passed ? 'You passed' : 'A few topics to revisit'}
        </h1>
        <p className="sub mt-1.5">{title}</p>
        {refused
          ? <p className="sub mt-3 text-sm">This test could not be saved, so it does not count.</p>
          : passed && saved && <p className="status">The stages ahead are open</p>}
        {!passed && !refused && <p className="sub mt-1.5">Look at the topics below, then try again whenever you like.</p>}

        {solid.length > 0 && <section className="mt-5"><h2 className="text-base">Solid</h2>{list(solid)}</section>}
        {revisit.length > 0 && <section className="mt-5"><h2 className="text-base">To revisit</h2>{list(revisit)}</section>}

        <section className="mt-5">
          <h2 className="text-base">Score</h2>
          <p className="sub mt-1.5">{hideScores ? scoreLabel(score) : `${right} of ${round.questionIds.length} right`}</p>
        </section>

        {trend.length > 1 && (
          <section className="mt-5">
            <h2 className="text-base">Your tries</h2>
            <ol className="mt-2 flex flex-col gap-1">
              {trend.map((s, i) => (
                <li key={i} className="sub">
                  Try {i + 1}: {hideScores ? scoreLabel(s) : `${Math.round(s * 100)}%`}{i === trend.length - 1 && ' (this one)'}
                </li>
              ))}
            </ol>
          </section>
        )}

        {result && saved === undefined && (
          <p className="sub mt-3 text-sm" role="status">Saved on this device. It will sync when you are back online.</p>
        )}
        <div className="actions mt-[22px]">
          {revisit.length > 0 && (
            <Link className="btn primary" href={`/train?chapters=${revisit.map(v => v.chapterId).join(',')}`} onClick={onLeave}>Training</Link>
          )}
          <button type="button" className={`btn${revisit.length ? '' : ' primary'}`} disabled={!result} onClick={onAgain}>Try again</button>
          <Link className="btn" href={backHref} onClick={onLeave}>Done</Link>
        </div>
      </div>
    </main>
  );
}
