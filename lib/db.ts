import 'server-only';
import { neon } from '@neondatabase/serverless';
import { missedIds } from './missed.ts';
import type { QuestionSource } from './notes-view.ts';
import { formatQuestionAnswer, PASS, type QuestionKind, type QuizQuestion, type Round } from './round.ts';

// Created per call so that a build without DATABASE_URL can still load this module.
export const databaseUrl = () => (process.env.DATABASE_URL ?? '').trim().replace(/^["']|["']$/g, '');
export const db = () => neon(databaseUrl());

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
  covered?: string[]; // the stages a test or final covers, for passes
  finishedAt: Date; // when it was played, which may be long before it could be sent
}): Promise<void> {
  const s = session;
  const sql = db();
  const at = s.finishedAt.toISOString();
  // finish_session stamps now(), which stays the same through a transaction, so those stamps are the ones to
  // move. A repeated save writes no stamps, so it moves nothing.
  await sql.transaction([sql`select finish_session(
    ${s.userId}, ${s.sessionId}, ${s.subjectId}, ${s.kind}, ${s.chapterId}, ${s.block},
    ${s.startedAt}, ${s.score}, ${s.cleared}, ${JSON.stringify(s.attempts)}::jsonb, ${s.covered ?? null}::uuid[]
  )`,
  sql`update attempts set answered_at = ${at}::timestamptz where session_id = ${s.sessionId} and answered_at = now()`,
  sql`update chapter_progress set clear_times = array_replace(clear_times, now(), ${at}::timestamptz)
    where user_id = ${s.userId} and chapter_id = ${s.chapterId}`,
  sql`update quiz_sessions set finished_at = ${at}::timestamptz where id = ${s.sessionId} and user_id = ${s.userId} and finished_at = now()`,
  ]);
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

// Everything the path screen shows. Null when the subject does not exist.
export async function loadPath(userId: string, subjectId: string) {
  const sql = db();
  const [subjects, chapters, progress, sessions, recent, users] = await Promise.all([
    sql`select name from subjects where id = ${subjectId}`,
    sql`select c.id, c.title, c.unit_title from chapters c join subjects s on s.id = c.subject_id
      where s.id = ${subjectId} order by c.order_index, c.id`,
    sql`select p.chapter_id, p.clear_times, p.skipped from chapter_progress p
      join chapters c on c.id = p.chapter_id
      where p.user_id = ${userId} and c.subject_id = ${subjectId}`,
    sql`select kind, covered_chapter_ids from quiz_sessions
      where user_id = ${userId} and subject_id = ${subjectId} and kind in ('test', 'final')
        and finished_at is not null and score >= ${PASS}`,
    sql`select kind, chapter_id, block, finished_at from quiz_sessions
      where user_id = ${userId} and subject_id = ${subjectId} and finished_at is not null
      order by finished_at desc limit 10`,
    sql`select timezone from users where id = ${userId}`,
  ]);
  if (!subjects[0]) return null;
  return {
    name: subjects[0].name as string,
    chapters: chapters.map(row => ({
      id: row.id as string,
      title: row.title as string,
      unitTitle: (row.unit_title as string | null) ?? null,
    })),
    progress: progress.map(row => ({
      chapterId: row.chapter_id as string,
      clears: (row.clear_times as (string | Date)[]).map(time => new Date(time)),
      skipped: row.skipped as boolean,
    })),
    passed: sessions.map(row => ({ kind: row.kind as 'test' | 'final', covered: (row.covered_chapter_ids as string[] | null) ?? [] })),
    recentSessions: recent.map(row => ({
      kind: row.kind as 'stage' | 'test' | 'final',
      chapterId: (row.chapter_id as string | null) ?? null,
      block: (row.block as number | null) ?? null,
      at: new Date(row.finished_at as string | Date),
    })),
    timeZone: (users[0]?.timezone as string) ?? 'Asia/Kuala_Lumpur',
  };
}

// False when the chapter does not exist.
export async function skipChapter(userId: string, chapterId: string): Promise<boolean> {
  const rows = await db()`insert into chapter_progress (user_id, chapter_id, skipped)
    select ${userId}, c.id, true from chapters c
    where c.id = ${chapterId}
    on conflict (user_id, chapter_id) do update set skipped = true
    returning chapter_id`;
  return rows.length > 0;
}

// One row per round. Another user's id is left untouched.
export async function saveStudyTime(userId: string, id: string, ms: number): Promise<void> {
  await db()`insert into study_log (id, user_id, ms) values (${id}, ${userId}, ${ms})
    on conflict (id) do update set ms = greatest(study_log.ms, excluded.ms)
    where study_log.user_id = excluded.user_id`;
}

// Flashcards of those chapters. subjectId is null when none exist.
export async function loadCards(chapterIds: string[]) {
  const rows = await db()`select s.id as subject_id, q.id, q.prompt,
      coalesce(q.correct_answer, q.model_answer) as answer, q.explanation
    from chapters c join subjects s on s.id = c.subject_id
    left join questions q on q.chapter_id = c.id and q.type = 'flashcard' and q.status = 'approved'
    where c.id = any(${chapterIds}::uuid[])`;
  return {
    subjectId: (rows[0]?.subject_id as string | undefined) ?? null,
    cards: rows.filter(row => row.id).map(row => ({
      id: row.id as string,
      prompt: row.prompt as string,
      answer: row.answer as string | null,
      explanation: row.explanation as string | null,
    })),
  };
}

type QuestionBase = {
  id: string;
  prompt: string;
  explanation: string | null;
  difficulty: 1 | 2 | 3;
  source: QuestionSource | null;
};

function parseStructuredRubric(mp: unknown, modelAnswer: string): { keyPoints: string[]; marks: number } {
  const validStrings = (arr: unknown[]) => arr.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
  let keyPoints: string[] = [];
  let marks = 1;
  if (Array.isArray(mp)) {
    keyPoints = validStrings(mp);
    marks = Math.max(1, keyPoints.length);
  } else if (mp && typeof mp === 'object') {
    const obj = mp as { marks?: unknown; keyPoints?: unknown };
    if (Array.isArray(obj.keyPoints)) keyPoints = validStrings(obj.keyPoints);
    marks = typeof obj.marks === 'number' && obj.marks > 0 ? obj.marks : Math.max(1, keyPoints.length);
  }
  if (keyPoints.length === 0 && modelAnswer) keyPoints = [modelAnswer];
  return { keyPoints, marks };
}

function hydrateStructuredQuestion(base: QuestionBase, row: Record<string, unknown>): QuizQuestion | null {
  const modelAnswer = (row.model_answer as string | null) ?? '';
  const { keyPoints, marks } = parseStructuredRubric(row.marking_points, modelAnswer);
  if (!modelAnswer && keyPoints.length === 0) return null;
  return { ...base, type: 'structured', options: [], correct: 'rubric', marks, modelAnswer, keyPoints };
}

function hydrateMatchingQuestion(base: QuestionBase, row: Record<string, unknown>): QuizQuestion | null {
  const opts = row.options as { left?: { id: string; text: string }[]; right?: { id: string; text: string }[] } | null;
  const correct = (row.correct_answer as string | null) ?? '';
  if (!opts || !Array.isArray(opts.left) || !Array.isArray(opts.right) || opts.left.length < 2 || !correct) return null;
  return { ...base, type: 'matching', options: [], leftItems: opts.left, rightItems: opts.right, correct };
}

function hydrateClozeQuestion(base: QuestionBase, row: Record<string, unknown>): QuizQuestion | null {
  const opts = row.options as { template?: string; blanks?: string[]; distractors?: string[] } | null;
  if (!opts || typeof opts.template !== 'string' || !Array.isArray(opts.blanks) || opts.blanks.length === 0) return null;
  const distractors = Array.isArray(opts.distractors) ? opts.distractors : [];
  const bank = [...opts.blanks, ...distractors].map((text, idx) => ({ id: `w${idx}`, text }));
  return {
    ...base,
    type: 'cloze',
    options: [],
    template: opts.template,
    blanks: opts.blanks,
    distractors,
    bank,
    correct: JSON.stringify(opts.blanks),
  };
}

function hydrateQuestion(row: Record<string, unknown>): QuizQuestion | null {
  const type = row.type as QuestionKind;
  const base: QuestionBase = {
    id: row.id as string,
    prompt: row.prompt as string,
    explanation: (row.explanation as string | null) ?? null,
    difficulty: (row.difficulty as 1 | 2 | 3) ?? 2,
    source: (row.source as QuestionSource | null) ?? null,
  };

  if (type === 'structured') return hydrateStructuredQuestion(base, row);
  if (type === 'matching') return hydrateMatchingQuestion(base, row);
  if (type === 'cloze') return hydrateClozeQuestion(base, row);

  const options = row.options as { id: string; text: string }[] | null;
  const correct = row.correct_answer as string | null;
  if (!Array.isArray(options) || options.length < 2 || !correct) return null;
  return {
    ...base,
    type: type === 'multi' || type === 'scenario' ? type : 'mcq',
    options,
    correct,
    multi: type === 'multi',
  };
}

// A stage round's chapter: its path (for lock and status) and every question a round may draw.
// Null when the chapter does not exist.
export async function loadStage(userId: string, chapterId: string) {
  const sql = db();
  const chapters = await sql`select c.subject_id, c.title, c.unit_title from chapters c where c.id = ${chapterId}`;
  if (!chapters[0]) return null;
  const subjectId = chapters[0].subject_id as string;
  const [path, rawQuestions] = await Promise.all([
    loadPath(userId, subjectId),
    // `source`: the notes section a question points at, else one holding its page, else none.
    sql`select q.id, q.type, q.prompt, q.options, q.correct_answer, q.model_answer, q.marking_points, q.explanation, q.difficulty,
        (select jsonb_build_object('sectionId', x.id, 'pageNumber', (q.source_ref->>'pageNumber')::int)
          from note_sections x join documents d on d.id = x.document_id
          where d.chapter_id = q.chapter_id
            and (q.source_ref->>'pageNumber')::int = any(x.source_pages)
          order by (x.id::text = q.source_ref->>'sectionId') desc, x.batch_number, x.position limit 1) as source
      from questions q
      where q.chapter_id = ${chapterId}
        and q.type in ('mcq', 'scenario', 'multi', 'structured', 'matching', 'cloze')
        and q.status = 'approved' and not q.is_bonus`,
  ]);
  if (!path) return null;
  const questions = rawQuestions
    .map(r => hydrateQuestion(r as Record<string, unknown>))
    .filter((q): q is QuizQuestion => q !== null);
  return {
    subjectId,
    title: chapters[0].title as string,
    unitTitle: (chapters[0].unit_title as string | null) ?? null,
    path,
    questions,
  };
}

// What a new round needs besides the pool. `seen` is oldest first.
export async function loadRotation(userId: string, chapterId: string) {
  const sql = db();
  const [attempts, users] = await Promise.all([
    sql`select a.question_id from attempts a
      join quiz_sessions s on s.id = a.session_id join questions q on q.id = a.question_id
      where s.user_id = ${userId} and q.chapter_id = ${chapterId} and q.status = 'approved' order by a.answered_at`,
    sql`select hide_scores from users where id = ${userId}`,
  ]);
  return {
    seen: attempts.map(row => row.question_id as string),
    hideScores: Boolean(users[0]?.hide_scores),
  };
}

// When this user's round was saved, or null if it has not been.
export async function sessionFinishedAt(userId: string, sessionId: string): Promise<Date | null> {
  const rows = await db()`select finished_at from quiz_sessions where id = ${sessionId} and user_id = ${userId}`;
  return rows[0] ? new Date(rows[0].finished_at as string) : null;
}

// Every question a test of this subject may draw, with its topic, plus what a new attempt needs.
// Null when the subject is not this user's. `which` is a block (0-based) or 'final'.
export async function loadTestPool(userId: string, subjectId: string, which: number | 'final') {
  const sql = db();
  const [path, rawQuestions, attempts, sessions, users] = await Promise.all([
    loadPath(userId, subjectId),
    sql`select q.id, q.type, q.chapter_id, q.prompt, q.options, q.correct_answer, q.model_answer, q.marking_points, q.explanation, q.difficulty
      from questions q join chapters c on c.id = q.chapter_id join subjects s on s.id = c.subject_id
      where s.id = ${subjectId}
        and q.type in ('mcq', 'scenario', 'multi', 'structured', 'matching', 'cloze')
        and q.status = 'approved' and not q.is_bonus`,
    sql`select a.question_id, a.is_correct, a.answered_at from attempts a
      join quiz_sessions s on s.id = a.session_id
      where s.user_id = ${userId} and s.subject_id = ${subjectId} order by a.answered_at`,
    // Past scores of this very test, oldest first.
    sql`select id, score from quiz_sessions
      where user_id = ${userId} and subject_id = ${subjectId} and finished_at is not null
        and kind = ${which === 'final' ? 'final' : 'test'} and block is not distinct from ${which === 'final' ? null : which}
      order by finished_at`,
    sql`select hide_scores from users where id = ${userId}`,
  ]);
  if (!path) return null;
  const questions = rawQuestions
    .map(r => {
      const hydrated = hydrateQuestion(r as Record<string, unknown>);
      return hydrated ? { ...hydrated, chapterId: r.chapter_id as string } : null;
    })
    .filter((q): q is QuizQuestion & { chapterId: string } => q !== null);
  return {
    path,
    questions,
    seen: attempts.map(row => row.question_id as string),
    missed: missedIds(attempts.map(row => ({
      questionId: row.question_id as string,
      correct: Boolean(row.is_correct),
      at: new Date(row.answered_at as string),
    }))),
    history: sessions.map(row => ({ sessionId: row.id as string, score: Number(row.score) })),
    hideScores: Boolean(users[0]?.hide_scores),
  };
}

export async function listSubjects() {
  const rows = await db()`select id, name from subjects order by name, id`;
  return rows as { id: string; name: string }[];
}

// Goal, setting and study time for the learner's local day (users.timezone).
export async function loadSettings(userId: string) {
  const rows = await db()`select u.timezone, u.hide_scores, u.daily_goal_minutes,
      coalesce((select sum(l.ms) from study_log l where l.user_id = u.id
        and (l.studied_at at time zone u.timezone)::date = (now() at time zone u.timezone)::date), 0)::int as today_ms
    from users u where u.id = ${userId}`;
  const row = rows[0];
  return {
    timeZone: (row?.timezone as string) ?? 'Asia/Kuala_Lumpur',
    hideScores: Boolean(row?.hide_scores),
    goalMinutes: (row?.daily_goal_minutes as number) ?? 10,
    todayMs: (row?.today_ms as number) ?? 0,
  };
}

// Values must be validated by the caller.
export async function saveSettings(userId: string, s: { hideScores: boolean; timeZone: string; goalMinutes: number }): Promise<void> {
  await db()`insert into users (id, timezone, hide_scores, daily_goal_minutes)
    values (${userId}, ${s.timeZone}, ${s.hideScores}, ${s.goalMinutes})
    on conflict (id) do update set timezone = excluded.timezone, hide_scores = excluded.hide_scores,
      daily_goal_minutes = excluded.daily_goal_minutes`;
}

export type ReminderSlot = 'morning' | 'afternoon' | 'evening';

export async function loadReminderSlot(userId: string): Promise<ReminderSlot> {
  const rows = await db()`select reminder_slot from users where id = ${userId}`;
  return (rows[0]?.reminder_slot as ReminderSlot) ?? 'evening';
}

// Values must be validated by the caller.
export async function saveReminderSlot(userId: string, slot: ReminderSlot): Promise<void> {
  await saveUser(userId, null);
  await db()`update users set reminder_slot = ${slot} where id = ${userId}`;
}

// Keys are validated by the caller. A device that signs in as someone else moves to that user.
export async function saveSubscription(userId: string, endpoint: string, p256dh: string, auth: string): Promise<void> {
  await saveUser(userId, null);
  await db()`insert into push_subscriptions (endpoint, user_id, p256dh, auth)
    values (${endpoint}, ${userId}, ${p256dh}, ${auth})
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`;
}

export async function deleteSubscription(userId: string, endpoint: string): Promise<void> {
  await db()`delete from push_subscriptions where endpoint = ${endpoint} and user_id = ${userId}`;
}

// The cron route trusts its own secret, not a user: the endpoint alone names the row.
export async function dropSubscription(endpoint: string): Promise<void> {
  await db()`delete from push_subscriptions where endpoint = ${endpoint}`;
}

// Learners with a subscription and this slot, with their own local day, today's time and last study day.
// joined_day: the later of sign-up and the first subscription, so turning reminders on is not "away".
export async function loadReminderCandidates(slot: ReminderSlot) {
  const rows = await db()`select u.id, u.daily_goal_minutes, (now() at time zone u.timezone)::date::text as today,
      u.last_reminded_on::text as last_reminded_on,
      coalesce((select sum(l.ms) from study_log l where l.user_id = u.id
        and (l.studied_at at time zone u.timezone)::date = (now() at time zone u.timezone)::date), 0)::int as today_ms,
      (select max((l.studied_at at time zone u.timezone)::date)::text from study_log l
        where l.user_id = u.id and l.ms > 0) as last_study_day,
      greatest((u.created_at at time zone u.timezone)::date,
        (select (min(s.created_at) at time zone u.timezone)::date from push_subscriptions s where s.user_id = u.id))::text as joined_day
    from users u
    where u.reminder_slot = ${slot} and exists (select 1 from push_subscriptions s where s.user_id = u.id)`;
  return rows as {
    id: string; daily_goal_minutes: number; today: string; last_reminded_on: string | null;
    today_ms: number; last_study_day: string | null; joined_day: string;
  }[];
}

export async function loadSubscriptions(userIds: string[]) {
  const rows = await db()`select user_id, endpoint, p256dh, auth from push_subscriptions where user_id = any(${userIds})`;
  return rows as { user_id: string; endpoint: string; p256dh: string; auth: string }[];
}

// True for the one run that records the day: a repeated cron run gets false and sends nothing.
export async function claimReminderDay(userId: string, day: string): Promise<boolean> {
  const rows = await db()`update users set last_reminded_on = ${day}::date
    where id = ${userId} and last_reminded_on is distinct from ${day}::date returning id`;
  return rows.length > 0;
}

export async function releaseReminderDay(userId: string, day: string): Promise<void> {
  await db()`update users set last_reminded_on = null where id = ${userId} and last_reminded_on = ${day}::date`;
}

// Attempts of one learner, newest rule in lib/missed.ts. subjectId null: every subject.
async function loadMissed(userId: string, subjectId: string | null) {
  const rows = await db()`select a.question_id, a.is_correct, a.answered_at, s.subject_id
    from attempts a join quiz_sessions s on s.id = a.session_id
      join questions q on q.id = a.question_id and q.status = 'approved'
    where s.user_id = ${userId} and (${subjectId}::uuid is null or s.subject_id = ${subjectId})`;
  return rows.map(r => ({ subject: r.subject_id as string, questionId: r.question_id as string, correct: r.is_correct as boolean, at: new Date(r.answered_at as string) }));
}

// One deck per subject: flashcard count and how many questions are missed right now.
export async function loadDecks(userId: string) {
  const [subjects, counts, attempts] = await Promise.all([
    listSubjects(),
    db()`select c.subject_id, count(q.id)::int as n from chapters c
      join questions q on q.chapter_id = c.id and q.type = 'flashcard' and q.status = 'approved'
      group by c.subject_id`,
    loadMissed(userId, null),
  ]);
  return subjects.map(s => ({
    ...s,
    cards: (counts.find(r => r.subject_id === s.id)?.n as number | undefined) ?? 0,
    missed: missedIds(attempts.filter(a => a.subject === s.id)).length,
  }));
}

export type DeckCard = {
  id: string;
  chapterId: string;
  stageTitle: string;
  chapterTitle: string;
  prompt: string;
  answer: string | null;
  explanation: string | null;
};

// A deck's flashcards, plus the missed questions of that subject as cards (every question type
// formats a concise answer). Null when the subject does not exist.
export async function loadDeck(userId: string, subjectId: string) {
  const sql = db();
  const [subjects, chapters, rows, attempts] = await Promise.all([
    sql`select name from subjects where id = ${subjectId}`,
    sql`select c.id, c.title, coalesce(nullif(trim(c.unit_title), ''), c.title) as chapter_title
      from chapters c where c.subject_id = ${subjectId} order by c.order_index, c.id`,
    sql`select q.id, q.type, q.chapter_id, c.title as stage_title, coalesce(nullif(trim(c.unit_title), ''), c.title) as chapter_title,
        q.prompt, q.options, q.correct_answer, q.model_answer, q.marking_points, q.explanation, q.difficulty
      from questions q join chapters c on c.id = q.chapter_id join subjects s on s.id = c.subject_id
      where s.id = ${subjectId} and q.status = 'approved'
        and q.type in ('flashcard', 'mcq', 'scenario', 'multi', 'structured', 'matching', 'cloze')
      order by c.order_index, q.id`,
    loadMissed(userId, subjectId),
  ]);
  if (!subjects[0]) return null;

  const toCard = (r: (typeof rows)[number]): DeckCard | null => {
    const base = {
      id: r.id as string,
      chapterId: r.chapter_id as string,
      stageTitle: r.stage_title as string,
      chapterTitle: r.chapter_title as string,
      prompt: r.prompt as string,
      explanation: r.explanation as string | null,
    };
    if (r.type === 'flashcard') {
      return {
        ...base,
        answer: ((r.correct_answer ?? r.model_answer) as string | null) ?? null,
      };
    }
    const q = hydrateQuestion(r as Record<string, unknown>);
    if (!q) return null;
    return {
      ...base,
      prompt: q.type === 'cloze' && q.template ? `${q.prompt}\n\n${q.template.replace(/\{\{(\d+)\}\}/g, '___')}` : q.prompt,
      answer: formatQuestionAnswer(q),
    };
  };

  const byId = new Map<string, DeckCard>();
  for (const r of rows) {
    if (r.type !== 'flashcard') {
      const card = toCard(r);
      if (card) byId.set(card.id, card);
    }
  }

  const chapterList: string[] = [];
  for (const c of chapters) {
    const label = c.chapter_title as string;
    if (!chapterList.includes(label)) chapterList.push(label);
  }

  return {
    name: subjects[0].name as string,
    chapters: chapterList,
    cards: rows.filter(r => r.type === 'flashcard').map(toCard).filter((c): c is DeckCard => c !== null),
    missed: missedIds(attempts).flatMap(id => (byId.has(id) ? [byId.get(id)!] : [])),
  };
}

// Profile numbers: local days with study in the last 10 days, as YYYY-MM-DD.
export async function loadStudyDays(userId: string): Promise<string[]> {
  const rows = await db()`select distinct to_char(l.studied_at at time zone u.timezone, 'YYYY-MM-DD') as day
    from study_log l join users u on u.id = l.user_id
    where l.user_id = ${userId} and l.ms > 0 and l.studied_at > now() - interval '10 days'`;
  return rows.map(r => r.day as string);
}

// Local calendar day totals (YYYY-MM-DD + total ms) for weekly study tracking.
export async function loadDailyStudy(userId: string, weeks = 12): Promise<{ day: string; ms: number }[]> {
  const days = Math.max(7, weeks * 7 + 7);
  const rows = await db()`select to_char(l.studied_at at time zone u.timezone, 'YYYY-MM-DD') as day,
      coalesce(sum(l.ms), 0)::int as ms
    from study_log l join users u on u.id = l.user_id
    where l.user_id = ${userId} and l.ms > 0
      and l.studied_at > now() - make_interval(days => ${days})
    group by 1
    order by 1`;
  return rows.map(r => ({ day: r.day as string, ms: Number(r.ms) }));
}
