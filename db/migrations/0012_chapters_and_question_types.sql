-- Chapter hierarchy (`chapters.unit_title`) and full 6-type question support (`matching`, `cloze`).
-- Safe to run again on every deploy.

alter table chapters add column if not exists unit_title text;

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'questions_type_check'
      and pg_get_constraintdef(oid) like '%matching%'
      and pg_get_constraintdef(oid) like '%cloze%'
  ) then
    alter table questions drop constraint if exists questions_type_check;
    alter table questions add constraint questions_type_check
      check (type in ('mcq', 'flashcard', 'structured', 'multi', 'scenario', 'matching', 'cloze'));
  end if;
end $$;
