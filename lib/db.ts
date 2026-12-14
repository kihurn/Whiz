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

// A null time zone keeps the stored one, or the default for a new row.
export async function saveUser(userId: string, timezone: string | null): Promise<void> {
  await db()`insert into users (id, timezone)
    values (${userId}, coalesce(${timezone}, 'Asia/Kuala_Lumpur'))
    on conflict (id) do update set timezone = coalesce(${timezone}, users.timezone)`;
}
