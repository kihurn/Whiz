-- Notes, questions and flashcards go live by themselves: no approval step. Safe to run again.
-- The status columns stay; 'draft' on a question now only means the owner removed it.
alter table note_sections alter column status set default 'approved';
-- One job of each kind per lecture, so the chain can ask for the next one any number of times.
create unique index if not exists generation_jobs_one on generation_jobs (document_id, kind);
