-- Pictures of a lecture page worth showing beside the notes. Safe to run again.
-- A crop of the page as fractions of it; the picture is drawn from the PDF, no image file is stored.
-- source: 'auto' found in the PDF, 'drawn' marked by the owner. kept false: the owner removed it.
create table if not exists page_figures (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references documents (id) on delete cascade,
  page_no int not null check (page_no > 0),
  x real not null check (x >= 0),
  y real not null check (y >= 0),
  w real not null check (w > 0),
  h real not null check (h > 0),
  caption text not null default '',
  source text not null check (source in ('auto', 'drawn')),
  kept boolean not null default true,
  check (x + w <= 1.001 and y + h <= 1.001),
  unique (document_id, page_no, x, y, w, h)
);
