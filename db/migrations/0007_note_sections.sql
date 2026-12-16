-- Draft notes written from a lecture, one row per section. Safe to run again.
-- body: { paragraphs: text[], bullets: text[], keyTerms: [{term, definition}], tables: [{headers, rows}] }.
-- figures: the page images that matter, filled in later. Learners only ever see 'approved' rows.
create table if not exists note_sections (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents (id) on delete cascade,
  job_id uuid not null references generation_jobs (id) on delete cascade,
  batch_number int not null,
  position int not null,
  heading text not null,
  body jsonb not null,
  source_pages int[] not null,
  figures jsonb not null default '[]'::jsonb,
  check_flag boolean not null default false,
  check_reason text,
  status text not null default 'draft' check (status in ('draft', 'approved')),
  unique (job_id, batch_number, position)
);
create index if not exists note_sections_document on note_sections (document_id);
