-- Lecture PDFs and their page text. Safe to run again.

-- One row per uploaded lecture PDF. The file itself is in the private Blob store (blob_path).
-- chapter_id: the stage this lecture became. It is cleared if that stage is ever deleted alone.
create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references users (id) on delete cascade,
  subject_id uuid not null references subjects (id) on delete cascade,
  chapter_id uuid references chapters (id) on delete set null,
  title text not null,
  blob_path text not null,
  file_hash text not null, -- SHA-256 hex, computed by the server
  pages int not null check (pages > 0),
  bytes bigint not null check (bytes > 0),
  reviewed boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, file_hash)
);
create index if not exists documents_subject on documents (subject_id);

-- Text of one page. quality is 0 to 1 (lib/note-quality.ts); the owner edits text and sets source 'edited'.
create table if not exists note_pages (
  document_id uuid not null references documents (id) on delete cascade,
  page_no int not null check (page_no > 0),
  text text not null default '',
  source text not null check (source in ('layer', 'ocr', 'ai', 'edited')),
  quality real not null default 0 check (quality between 0 and 1),
  primary key (document_id, page_no)
);
