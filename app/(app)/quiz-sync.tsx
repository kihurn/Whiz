'use client';

import { useEffect } from 'react';
import { createOutbox } from '@/lib/quiz-outbox';
import { saveQuiz, type Finished } from './quiz/actions';

// The one outbox of this browser tab. The quiz reads its own result from it.
export const outbox = createOutbox<Finished, Awaited<ReturnType<typeof saveQuiz>>>(() => localStorage, saveQuiz);

// Mounted once for every signed-in page, so a round finished earlier still reaches the server
// when this page loads or the connection comes back, wherever she is in the app.
export function QuizSync({ userId }: { userId: string }) {
  useEffect(() => {
    const sync = () => void outbox.sync(userId);
    sync();
    window.addEventListener('online', sync);
    return () => window.removeEventListener('online', sync);
  }, [userId]);
  return null;
}
