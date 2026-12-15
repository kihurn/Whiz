'use client';

import { useEffect } from 'react';
import { createOutbox } from '@/lib/quiz-outbox';
import { saveQuiz, type Finished } from './quiz/actions';
import { saveTest, type FinishedTest } from './test/actions';

// A test waits under its own game slot; a stage round under its chapter.
export const testSlot = (subjectId: string, block: number | null) => `test:${subjectId}:${block ?? 'final'}`;

// The one outbox of this browser tab, for stage rounds and tests. Each reads its own result from it.
export const outbox = createOutbox<Finished | FinishedTest, Awaited<ReturnType<typeof saveQuiz>> | Awaited<ReturnType<typeof saveTest>>>(
  () => localStorage,
  finished => 'subjectId' in finished ? saveTest(finished) : saveQuiz(finished),
  finished => 'subjectId' in finished ? testSlot(finished.subjectId, finished.block) : finished.chapterId,
);

// Mounted once for every signed-in page, so a round finished earlier still reaches the server
// when this page loads or the connection comes back, wherever she is in the app.
export function QuizSync({ userId }: { userId: string }) {
  useEffect(() => {
    const sync = () => void outbox.sync(userId);
    sync();
    const visible = () => document.visibilityState === 'visible' && sync();
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', visible);
    return () => {
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [userId]);
  return null;
}
