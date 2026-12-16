-- Generated questions: new types, a draft state and where each came from. Safe to run again.
-- difficulty (1 to 3) and status (default 'approved', which the seeded rows keep) already exist.
-- A generated row is inserted as 'draft' and reaches learners only once it is 'approved'.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'questions_type_check' and pg_get_constraintdef(oid) like '%scenario%') then
    alter table questions drop constraint if exists questions_type_check;
    alter table questions add constraint questions_type_check check (type in ('mcq', 'flashcard', 'structured', 'multi', 'scenario'));
  end if;
end $$;
do $$ begin
  alter table questions add constraint questions_status_check check (status in ('draft', 'approved'));
exception when duplicate_object then null; end $$;
-- { "sectionId": uuid, "pageNumber": int } in the lecture notes. The older text column `source` says who wrote the row.
alter table questions add column if not exists source_ref jsonb;
