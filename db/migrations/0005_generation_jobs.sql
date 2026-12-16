-- Generation jobs and their batches. Safe to run again.

create table if not exists generation_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references users (id) on delete cascade,
  document_id uuid references documents (id) on delete cascade,
  kind text not null,
  status text not null default 'queued' check (status in ('queued', 'running', 'paused', 'done', 'failed')),
  total int not null check (total >= 0),
  done int not null default 0,
  error text,
  pause_reason text,
  retry_after timestamptz,
  params jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists generation_jobs_user on generation_jobs (user_id, created_at desc);
create index if not exists generation_jobs_open on generation_jobs (status) where status in ('queued', 'running', 'paused');

create table if not exists generation_batches (
  job_id uuid not null references generation_jobs (id) on delete cascade,
  batch_number int not null,
  status text not null default 'pending' check (status in ('pending', 'running', 'done', 'failed')),
  lease_until timestamptz,
  lease_token uuid,
  attempts int not null default 0,
  result jsonb,
  primary key (job_id, batch_number)
);
