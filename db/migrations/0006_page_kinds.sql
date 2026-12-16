-- What kind of slide a page is, and the links found on it. Safe to run again.
-- kind: clean, little-text, picture (nothing readable beyond a title) or video (has a video link).
-- links: [{ "url": text, "host": text, "video": boolean }], http and https only.
do $$ begin
  if not exists (select 1 from information_schema.columns where table_name = 'note_pages' and column_name = 'kind') then
    alter table note_pages add column kind text not null default 'clean';
    -- Pages read before this: a flagged page with almost nothing on it is a picture slide, other flagged pages have little text.
    -- Runs once, with the column, so a later re-scan is never undone.
    update note_pages set kind = case when quality <= 0.3 and length(btrim(text)) < 120 then 'picture' else 'little-text' end
      where source in ('layer', 'ocr') and quality < 0.5;
  end if;
end $$;
alter table note_pages add column if not exists links jsonb not null default '[]';
do $$ begin
  alter table note_pages add constraint note_pages_kind_check check (kind in ('clean', 'little-text', 'picture', 'video'));
exception when duplicate_object then null; end $$;
