-- A passed test or final remembers the stages it covered. Safe to run again.

alter table quiz_sessions add column if not exists covered_chapter_ids uuid[];

-- Rows saved before this column: what the path covers today (same rule as buildPath in lib/path.ts).
-- A test or final with nothing on the path today gets '{}', which matches no node.
-- Only rows still null are touched, so a repeat run keeps what was saved since.
with ranked as (
  select id, subject_id,
    row_number() over (partition by subject_id order by order_index, id) - 1 as pos,
    count(*) over (partition by subject_id) as n
  from chapters
), sized as (
  select *, case when n < 4 then 1 else greatest(2, ceil(n / 5.0)::int) end as blocks from ranked
), placed as (
  select *, n / blocks as base, n % blocks as extra from sized
), blocked as (
  select id, subject_id, pos, n, blocks,
    case when pos < extra * (base + 1) then pos / (base + 1) else extra + (pos - extra * (base + 1)) / base end as block
  from placed
)
update quiz_sessions s set covered_chapter_ids = coalesce((
  select array_agg(b.id order by b.pos) from blocked b
  where b.subject_id = s.subject_id
    and case s.kind
      when 'final' then b.n >= 2
      else b.block = s.block and b.block < b.blocks - 1
    end
), '{}')
where s.kind in ('test', 'final') and s.covered_chapter_ids is null;

-- finish_session with the covered stages. The 10-argument version stays for old callers.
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
  p_attempts jsonb,
  p_covered uuid[]
) returns void
language plpgsql
as $$
begin
  perform finish_session(p_user, p_session, p_subject, p_kind, p_chapter, p_block, p_started, p_score, p_cleared, p_attempts);
  -- A replay finds the row already set and changes nothing.
  update quiz_sessions
    set covered_chapter_ids = p_covered
    where id = p_session and user_id = p_user and kind in ('test', 'final') and covered_chapter_ids is null;
end;
$$;
