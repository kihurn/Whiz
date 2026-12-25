'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth/server';
import { finishSession, isUuid, loadPath, loadStage, sessionFinishedAt } from '@/lib/db';
import { openStages } from '@/lib/path';
import { statusAround } from '@/lib/progress';
import { playedAt, regrade, toRegradeEntry } from '@/lib/round';

// What a finished round sends: ids, chosen options and times. Nothing here is believed unchecked.
export type Finished = {
  sessionId: string;
  chapterId: string;
  startedAt: number;
  finishedAt?: number;
  questionIds: string[];
  picks: { questionId: string; optionId: string; ms: number }[];
};

// Null means this round can never be saved, so the sender settles it. A throw means try again later.
export async function saveQuiz(finished: Finished) {
  const user = await requireUser();
  const { sessionId, chapterId, startedAt, finishedAt, questionIds, picks } = finished ?? {};
  if (!isUuid(sessionId) || !isUuid(chapterId) || !Number.isFinite(startedAt)) return null;
  const stage = await loadStage(user.id, chapterId);
  if (!stage) return null;

  // A repeated save checks nothing again: the round is already in, whatever the content is now.
  let at = await sessionFinishedAt(user.id, sessionId);
  if (!at) {
    if (!openStages(stage.path).has(chapterId)) return null;
    const graded = regrade(sessionId, questionIds, picks,
      new Map(stage.questions.map(q => [q.id, toRegradeEntry(q)])));
    if (!graded) return null;
    await finishSession({
      userId: user.id, sessionId, subjectId: stage.subjectId, kind: 'stage', chapterId, block: null,
      ...playedAt(startedAt, finishedAt),
      ...graded,
    });
    at = await sessionFinishedAt(user.id, sessionId);
  }
  revalidatePath('/path/[subjectId]', 'page'); // Back must show the new clear
  if (!at) return null;
  // Read from what is stored, so a retry after a lost answer reads the same as the first save would.
  const path = (await loadPath(user.id, stage.subjectId))!;
  const clears = path.progress.find(row => row.chapterId === chapterId)?.clears ?? [];
  // A clear carries the very time of its round.
  return { ...statusAround(clears, at, path.timeZone), cleared: clears.some(clear => clear.getTime() === at.getTime()) };
}
