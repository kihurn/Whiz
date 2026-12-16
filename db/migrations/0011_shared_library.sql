-- Shared study library across all allowed accounts, with per-user progress kept separate.
-- Safe to run again.

-- One-time cleanup & schema shift when upgrading from per-user subjects/documents.
do $$ begin
  if exists (select 1 from pg_constraint where conname = 'subjects_user_id_legacy_id_key') then
    -- Approved one-time learner progress reset.
    truncate table attempts, quiz_sessions, chapter_progress, study_log;

    -- Keep one canonical row per legacy_id (preferring rows with documents, then canonical id).
    delete from subjects s
    where s.legacy_id is not null
      and s.id <> (
        select s2.id from subjects s2
        where s2.legacy_id = s.legacy_id
        order by (select count(*) from documents d where d.subject_id = s2.id) desc, s2.id desc
        limit 1
      );

    -- Keep one canonical row per case-insensitive subject name if duplicates exist.
    delete from subjects s
    where s.id <> (
      select s2.id from subjects s2
      where lower(s2.name) = lower(s.name)
      order by (select count(*) from documents d where d.subject_id = s2.id) desc, s2.id desc
      limit 1
    );

    -- Keep one canonical document per file_hash if duplicates exist.
    delete from documents d
    where d.id <> (
      select d2.id from documents d2
      where d2.file_hash = d.file_hash
      order by d2.created_at asc, d2.id asc
      limit 1
    );

    alter table subjects drop constraint subjects_user_id_legacy_id_key;
    alter table subjects add constraint subjects_legacy_id_key unique (legacy_id);
  end if;
end $$;

create unique index if not exists subjects_name_lower_idx on subjects (lower(name));

do $$ begin
  if exists (select 1 from pg_constraint where conname = 'documents_user_id_file_hash_key') then
    alter table documents drop constraint documents_user_id_file_hash_key;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'documents_file_hash_key') then
    alter table documents add constraint documents_file_hash_key unique (file_hash);
  end if;
end $$;

-- Shared library: any allowed user may record a quiz session against any shared subject.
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
  if exists (select 1 from quiz_sessions s where s.id = p_session and s.user_id = p_user) then
    return;
  end if;

  if not exists (select 1 from subjects s where s.id = p_subject) then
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
    round((a ->> 'ms')::numeric)::int
  from jsonb_array_elements(p_attempts) a;

  if p_kind = 'stage' and p_cleared then
    insert into chapter_progress (user_id, chapter_id, clear_times)
    values (p_user, p_chapter, array[now()])
    on conflict (user_id, chapter_id)
    do update set clear_times = chapter_progress.clear_times || now();
  end if;
end;
$$;
