'use server';

import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth/server';
import { finishSession, isUuid, loadTestPool, sessionFinishedAt } from '@/lib/db';
import { regrade } from '@/lib/round';
import { coveredChapters, FINAL_SIZE, TEST_SIZE } from '@/lib/test-block';

// What a finished test sends: ids, chosen options and times. `block` is null for the final.
export type FinishedTest = {
  sessionId: string;
  subjectId: string;
  block: number | null;
  startedAt: number;
  questionIds: string[];
  picks: { questionId: string; optionId: string; ms: number }[];
};

// Null means this test can never be saved, so the sender settles it. A throw means try again later.
export async function saveTest(finished: FinishedTest) {
  const user = await requireUser();
  const { sessionId, subjectId, block, startedAt, questionIds, picks } = finished ?? {};
  if (!isUuid(sessionId) || !isUuid(subjectId) || !Number.isFinite(startedAt)) return null;
  if (block !== null && !Number.isInteger(block)) return null;
  const which = block === null ? 'final' : block;

  // A repeated save checks nothing again: the test is already in, whatever the content is now.
  let at = await sessionFinishedAt(user.id, sessionId);
  if (!at) {
    const test = await loadTestPool(user.id, subjectId, which);
    if (!test) return null;
    const covered = coveredChapters(test.path.chapters.map(c => c.id), which);
    if (!covered) return null;
    const graded = regrade(sessionId, questionIds, picks,
      new Map(test.questions.filter(q => covered.includes(q.chapterId))
        .map(q => [q.id, { correct: q.correct, options: q.options.map(o => o.id), multi: q.multi }])),
      { max: block === null ? FINAL_SIZE : TEST_SIZE, hearts: null });
    if (!graded) return null;
    await finishSession({
      userId: user.id, sessionId, subjectId, kind: block === null ? 'final' : 'test', chapterId: null, block,
      startedAt: new Date(Math.min(Math.max(0, startedAt), Date.now())),
      covered,
      ...graded,
    });
    at = await sessionFinishedAt(user.id, sessionId);
  }
  revalidatePath('/path/[subjectId]', 'page'); // Back must show what a pass opened
  return at ? { saved: true as const } : null;
}
