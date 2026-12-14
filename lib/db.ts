import 'server-only';
import { neon } from '@neondatabase/serverless';
import type { Round } from './round.ts';

// Created per call so that a build without DATABASE_URL can still load this module.
export function db() {
  return neon(process.env.DATABASE_URL!);
}

export async function finishSession(session: {
  userId: string; // from the signed-in session, never from the client
  sessionId: string;
  subjectId: string;
  kind: 'stage' | 'test' | 'final';
  chapterId: string | null;
  block: number | null;
  startedAt: Date;
  score: number;
  cleared: boolean;
  attempts: Round['answers'];
}): Promise<void> {
  const s = session;
  await db()`select finish_session(
    ${s.userId}, ${s.sessionId}, ${s.subjectId}, ${s.kind}, ${s.chapterId}, ${s.block},
    ${s.startedAt}, ${s.score}, ${s.cleared}, ${JSON.stringify(s.attempts)}::jsonb
  )`;
}
