import 'server-only';
import { neon } from '@neondatabase/serverless';
import { PASS, type Round } from './round.ts';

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

// Check ids from the URL or a form first: Postgres throws on a malformed uuid.
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export async function firstSubjectId(userId: string): Promise<string | null> {
  const rows = await db()`select id from subjects where user_id = ${userId} order by name, id limit 1`;
  return (rows[0]?.id as string) ?? null;
}

// Everything the path screen shows. Null when the subject is not this user's.
export async function loadPath(userId: string, subjectId: string) {
  const sql = db();
  const [subjects, chapters, progress, sessions, users] = await Promise.all([
    sql`select name from subjects where id = ${subjectId} and user_id = ${userId}`,
    sql`select c.id, c.title from chapters c join subjects s on s.id = c.subject_id
      where s.id = ${subjectId} and s.user_id = ${userId} order by c.order_index, c.id`,
    sql`select p.chapter_id, p.clear_times, p.skipped from chapter_progress p
      join chapters c on c.id = p.chapter_id
      where p.user_id = ${userId} and c.subject_id = ${subjectId}`,
    sql`select kind, block from quiz_sessions
      where user_id = ${userId} and subject_id = ${subjectId} and kind in ('test', 'final')
        and finished_at is not null and score >= ${PASS}`,
    sql`select timezone from users where id = ${userId}`,
  ]);
  if (!subjects[0]) return null;
  return {
    name: subjects[0].name as string,
    chapters: chapters as { id: string; title: string }[],
    progress: progress.map(row => ({
      chapterId: row.chapter_id as string,
      clears: (row.clear_times as (string | Date)[]).map(time => new Date(time)),
      skipped: row.skipped as boolean,
    })),
    passed: sessions as { kind: 'test' | 'final'; block: number | null }[],
    timeZone: (users[0]?.timezone as string) ?? 'Asia/Kuala_Lumpur',
  };
}

// False when the chapter is not this user's.
export async function skipChapter(userId: string, chapterId: string): Promise<boolean> {
  const rows = await db()`insert into chapter_progress (user_id, chapter_id, skipped)
    select ${userId}, c.id, true from chapters c join subjects s on s.id = c.subject_id
    where c.id = ${chapterId} and s.user_id = ${userId}
    on conflict (user_id, chapter_id) do update set skipped = true
    returning chapter_id`;
  return rows.length > 0;
}
