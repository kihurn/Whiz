-- Phase 1 schema. Safe to run again. A later schema change goes in a new file:
-- `if not exists` never alters a table that is already there.

create table if not exists users (
  id text primary key, -- Neon Auth user id
  name text,
  timezone text not null default 'Asia/Kuala_Lumpur',
  hide_scores boolean not null default false
);

create table if not exists subjects (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references users (id) on delete cascade,
  name text not null,
  exam_date date,
  legacy_id text,
  unique (user_id, legacy_id)
);

create table if not exists chapters (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references subjects (id) on delete cascade,
  title text not null,
  order_index int not null,
  legacy_id text,
  unique (subject_id, legacy_id)
);

create table if not exists questions (
  id uuid primary key default gen_random_uuid(),
  chapter_id uuid not null references chapters (id) on delete cascade,
  type text not null check (type in ('mcq', 'flashcard', 'structured')),
  prompt text not null,
  options jsonb,
  correct_answer text,
  model_answer text,
  marking_points jsonb,
  explanation text,
  difficulty smallint not null check (difficulty between 1 and 3),
  status text not null default 'approved',
  source text not null default 'manual',
  is_bonus boolean not null default false,
  legacy_id text,
  unique (chapter_id, legacy_id)
);

create table if not exists quiz_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references users (id) on delete cascade,
  subject_id uuid not null references subjects (id) on delete cascade,
  kind text not null check (kind in ('stage', 'test', 'final')),
  chapter_id uuid references chapters (id) on delete cascade,
  block int check (block >= 0), -- tests only, counts from 0
  started_at timestamptz not null,
  finished_at timestamptz,
  score numeric,
  cleared boolean not null default false,
  check (kind <> 'stage' or chapter_id is not null),
  check ((kind = 'test') = (block is not null))
);

create table if not exists attempts (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references quiz_sessions (id) on delete cascade,
  question_id uuid not null references questions (id) on delete cascade,
  answer text,
  is_correct boolean not null,
  time_taken_ms int,
  answered_at timestamptz not null default now(),
  unique (session_id, question_id)
);

create table if not exists chapter_progress (
  user_id text not null references users (id) on delete cascade,
  chapter_id uuid not null references chapters (id) on delete cascade,
  clear_times timestamptz[] not null default '{}',
  skipped boolean not null default false,
  primary key (user_id, chapter_id)
);

-- Saves a finished round in one transaction. A replayed session id changes nothing.
-- p_attempts: [{ "questionId": uuid, "optionId": text, "correct": boolean, "ms": number }]
-- (the shape of Round.answers in lib/round.ts)
create or replace function finish_session(
  p_user text,
  p_session uuid,
  p_subject uuid,
  p_kind text,
  p_chapter uuid,
  p_block int,
  p_started timestamptz,
  p_score numeric,
  p_cleared boolean,
  p_attempts jsonb
) returns void
language plpgsql
as $$
declare
  v_inserted uuid;
begin
  -- A retry must succeed even if a re-seed has since changed the content.
  if exists (select 1 from quiz_sessions s where s.id = p_session and s.user_id = p_user) then
    return;
  end if;

  if not exists (select 1 from subjects s where s.id = p_subject and s.user_id = p_user) then
    raise exception 'subject not found';
  end if;

  if p_chapter is not null
    and not exists (select 1 from chapters c where c.id = p_chapter and c.subject_id = p_subject) then
    raise exception 'chapter not found';
  end if;

  if jsonb_typeof(p_attempts) is distinct from 'array' or p_attempts = '[]'::jsonb then
    raise exception 'attempts must be a non-empty array';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_attempts) a
    where not exists (
      select 1 from questions q
      join chapters c on c.id = q.chapter_id
      where q.id = (a ->> 'questionId')::uuid and c.subject_id = p_subject
    )
  ) then
    raise exception 'question not found';
  end if;

  insert into quiz_sessions
    (id, user_id, subject_id, kind, chapter_id, block, started_at, finished_at, score, cleared)
  values
    (p_session, p_user, p_subject, p_kind, p_chapter, p_block, p_started, now(), p_score, p_cleared)
  on conflict (id) do nothing
  returning id into v_inserted;

  if v_inserted is null then
    -- A concurrent call got there first. Only the owner's replay is quiet.
    if not exists (select 1 from quiz_sessions s where s.id = p_session and s.user_id = p_user) then
      raise exception 'session not found';
    end if;
    return;
  end if;

  insert into attempts (session_id, question_id, answer, is_correct, time_taken_ms)
  select
    p_session,
    (a ->> 'questionId')::uuid,
    a ->> 'optionId',
    (a ->> 'correct')::boolean,
    round((a ->> 'ms')::numeric)::int -- browser timers give fractions
  from jsonb_array_elements(p_attempts) a;

  if p_kind = 'stage' and p_cleared then
    insert into chapter_progress (user_id, chapter_id, clear_times)
    values (p_user, p_chapter, array[now()])
    on conflict (user_id, chapter_id)
    do update set clear_times = chapter_progress.clear_times || now();
  end if;
end;
$$;
