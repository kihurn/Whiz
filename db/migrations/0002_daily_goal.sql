-- Daily goal and reminders. Safe to run again.

alter table users add column if not exists daily_goal_minutes int not null default 10
  check (daily_goal_minutes in (10, 20, 30, 40));
alter table users add column if not exists reminder_slot text not null default 'evening'
  check (reminder_slot in ('morning', 'afternoon', 'evening'));
-- Local day of the last reminder. Claim it before sending, so a repeated cron run sends nothing.
alter table users add column if not exists last_reminded_on date;
-- Days away are counted from here until the first study session.
alter table users add column if not exists created_at timestamptz not null default now();

-- One row per quiz or training session, finished or not. The client picks the id, so a retry adds nothing.
create table if not exists study_log (
  id uuid primary key,
  user_id text not null references users (id) on delete cascade,
  studied_at timestamptz not null default now(),
  ms int not null check (ms between 0 and 14400000)
);
create index if not exists study_log_user_time on study_log (user_id, studied_at);

-- A row means reminders are on for that device.
create table if not exists push_subscriptions (
  endpoint text primary key,
  user_id text not null references users (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
