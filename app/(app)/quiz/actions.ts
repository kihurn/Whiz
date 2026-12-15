'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth/server';
import { finishSession, isUuid, loadPath, loadStage } from '@/lib/db';
import { openStages } from '@/lib/path';
import { stageStatus } from '@/lib/progress';
import { regrade } from '@/lib/round';

// What a finished round sends: ids, chosen options and times. Nothing here is believed unchecked.
export type Finished = {
  sessionId: string;
  chapterId: string;
  startedAt: number;
  questionIds: string[];
  picks: { questionId: string; optionId: string; ms: number }[];
};

// Null means this round can never be saved, so the sender drops it. A throw means try again later.
export async function saveQuiz(finished: Finished) {
  const user = await requireUser();
  const { sessionId, chapterId, startedAt, questionIds, picks } = finished ?? {};
  if (!isUuid(sessionId) || !isUuid(chapterId) || !Number.isFinite(startedAt)) return null;
  const stage = await loadStage(user.id, chapterId);
  if (!stage || !openStages(stage.path).has(chapterId)) return null;
  const graded = regrade(sessionId, questionIds, picks,
    new Map(stage.questions.map(q => [q.id, { correct: q.correct, options: q.options.map(o => o.id) }])));
  if (!graded) return null;

  const clearsOf = (path: typeof stage.path) => path.progress.find(row => row.chapterId === chapterId)?.clears ?? [];
  const before = stageStatus(clearsOf(stage.path), new Date(), stage.path.timeZone);
  await finishSession({
    userId: user.id, sessionId, subjectId: stage.subjectId, kind: 'stage', chapterId, block: null,
    startedAt: new Date(Math.min(Math.max(0, startedAt), Date.now())),
    ...graded,
  });
  revalidatePath('/path/[subjectId]', 'page'); // Back must show the new clear
  // Read again rather than assume: a repeated save adds no clear.
  const clears = clearsOf((await loadPath(user.id, stage.subjectId))!);
  return { before, status: stageStatus(clears, new Date(), stage.path.timeZone), clears: clears.length };
}
