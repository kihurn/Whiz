import { openStages, nextStage, pathProgress, type PassedTest } from './path.ts';
import { stageStatus, type Status } from './progress.ts';

// What Home shows for one subject, from the same data the path page reads.
export function summarize(
  path: {
    chapters: { id: string; title?: string; unitTitle?: string | null }[];
    progress: { chapterId: string; clears: Date[]; skipped: boolean }[];
    passed: PassedTest[];
    timeZone: string;
  },
  now: Date,
) {
  const clears = new Map(path.progress.map(row => [row.chapterId, row.clears]));
  const statuses: Record<string, Status> = Object.fromEntries(
    path.chapters.map(({ id }) => [id, stageStatus(clears.get(id) ?? [], now, path.timeZone)]));
  const count = (wanted: Status) => path.chapters.filter(({ id }) => statuses[id] === wanted).length;
  return {
    total: path.chapters.length,
    started: path.chapters.filter(({ id }) => statuses[id] !== 'not-started').length,
    mastered: count('mastered'),
    ...pathProgress(path.chapters, count('mastered'), path.passed, count('refresh')),

    next: nextStage(path.chapters.map(({ id }) => id), openStages(path), statuses),
  };
}
