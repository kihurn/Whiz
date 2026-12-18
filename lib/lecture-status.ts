// The one status line of a lecture. Pure: runs under node --test.
import type { NotesJob } from './notes-gen.ts';

// Reasons that will not pass by themselves: only these (and a failed job) get a button.
const NEEDS_PERSON = ['approval_needed', 'auth', 'held'];
const WAITING: Record<string, string> = {
  approval_needed: 'The model server still has to approve this app.',
  auth: 'The model server did not accept the key.',
  held: 'Waiting for you to start it.',
  gpu_busy: 'The PC is busy. It resumes by itself.',
  queue_busy: 'The model server has a queue. It resumes by itself.',
  rate_limited: 'It resumes in a moment.',
  engine_offline: 'The PC may be off. It resumes by itself.',
  unreachable: 'The PC may be off. It resumes by itself.',
  disabled: 'The writer is turned off.',
};

export type LectureState = { read: boolean; ready: boolean; flagged: number; notes?: NotesJob; questions?: NotesJob };
export type Status = { text: string; busy: boolean; action?: { jobId: string; label: 'Resume' | 'Retry' } };

function activeJob(notes?: NotesJob, questions?: NotesJob): NotesJob | null {
  if (notes && notes.status !== 'done') return notes;
  if (questions && questions.status !== 'done') return questions;
  return null;
}

export function lectureStatus({ read, ready, flagged, notes, questions }: LectureState): Status {
  const job = activeJob(notes, questions);
  const pageWord = flagged === 1 ? 'page' : 'pages';
  const check = flagged ? ` ${flagged} ${pageWord} to check.` : '';
  if (job) {
    const what = job === notes ? 'notes' : 'questions';
    const parts = `${job.done} of ${job.total}`;
    if (job.status === 'failed') return { text: `The ${what} stopped at ${parts}.`, busy: false, action: { jobId: job.id, label: 'Retry' } };
    if (job.status === 'paused') {
      const reason = job.pauseReason ?? '';
      return {
        text: `${what === 'notes' ? 'Notes' : 'Questions'} paused at ${parts}. ${WAITING[reason] ?? 'It resumes by itself.'}`, busy: true,
        ...(NEEDS_PERSON.includes(reason) && { action: { jobId: job.id, label: 'Resume' as const } }),
      };
    }
    return { text: `Writing ${what}: ${parts} parts done.`, busy: true };
  }
  if (notes || ready) return { text: `Ready.${check}`, busy: false };
  if (!read) return { text: 'Reading the pages.', busy: true };
  return { text: `No notes yet.${check}`, busy: false };
}

export type Progress = { what: 'notes' | 'questions'; done: number; total: number; percent: number; paused: boolean; failed: boolean };

export function lectureProgress({ notes, questions }: { notes?: NotesJob; questions?: NotesJob }): Progress | null {
  const job = activeJob(notes, questions);
  if (!job || job.total <= 0) return null;
  return {
    what: job === notes ? 'notes' : 'questions',
    done: job.done,
    total: job.total,
    percent: Math.min(100, Math.round((job.done / job.total) * 100)),
    paused: job.status === 'paused',
    failed: job.status === 'failed',
  };
}
