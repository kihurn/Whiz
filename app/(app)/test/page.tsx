import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/server';
import { isUuid, loadTestPool } from '@/lib/db';
import { buildPath } from '@/lib/path';
import { MILESTONE_MIX, MILESTONE_PRIORITY_TYPES, selectAcross, TEST_MIX } from '@/lib/selection';
import { coveredChapters, isMilestoneTest, testMaxSize } from '@/lib/test-block';
import { TestPlayer } from './test-player';

type Params = { subject?: string | string[]; block?: string | string[]; final?: string | string[] };

function buildTestTitle(
  isFinal: boolean,
  testNode: ReturnType<typeof buildPath>[number] | undefined,
  covered: string[],
  ids: string[],
): string {
  if (isFinal) return 'Final: all stages';
  if (testNode?.kind === 'test' && testNode.title) return `Test: ${testNode.title}`;
  return `Test: stages ${ids.indexOf(covered[0]) + 1} to ${ids.indexOf(covered.at(-1)!) + 1}`;
}

function stripChapterId<T extends { chapterId: string }>(item: T): Omit<T, 'chapterId'> {
  const copy = { ...item };
  delete (copy as { chapterId?: string }).chapterId;
  return copy;
}

export default async function TestPage({ searchParams }: Readonly<{ searchParams: Promise<Params> }>) {
  const user = await requireUser();
  const { subject, block, final } = await searchParams;
  const subjectId = isUuid(subject) ? subject.toLowerCase() : null;
  const isFinal = final === '1';
  const blockNo = typeof block === 'string' && /^\d{1,3}$/.test(block) ? Number(block) : null;
  const which = isFinal ? 'final' : blockNo;
  const test = subjectId && which !== null ? await loadTestPool(user.id, subjectId, which) : null;
  if (!subjectId || !test || which === null) redirect('/');
  const ids = test.path.chapters.map(chapter => chapter.id);
  const covered = coveredChapters(test.path.chapters, which);
  if (!covered) redirect(`/path/${subjectId}`);

  const testNode = buildPath(test.path.chapters).find(
    n => (isFinal ? n.kind === 'final' : n.kind === 'test' && n.block === blockNo),
  );
  const testTitle = buildTestTitle(isFinal, testNode, covered, ids);

  const milestone = isMilestoneTest(test.path.chapters, which);
  const maxSize = testMaxSize(test.path.chapters, which);

  // Dealt here; the player shuffles options from its session id. The player keeps what it starts with, so a later refresh cannot swap it.
  const dealt = selectAcross(
    covered.map(id => test.questions.filter(q => q.chapterId === id)),
    maxSize,
    test.seen,
    Math.random,
    milestone ? MILESTONE_MIX : TEST_MIX,
    milestone ? { priorityTypes: MILESTONE_PRIORITY_TYPES, missedIds: test.missed } : undefined,
  ).map(stripChapterId);
  const titles = new Map(test.path.chapters.map(chapter => [chapter.id, chapter.title]));

  return (
    <TestPlayer
      key={`${subjectId}:${which}`}
      userId={user.id}
      subjectId={subjectId}
      block={isFinal ? null : blockNo}
      title={testTitle}
      backHref={`/path/${subjectId}`}
      questions={dealt}
      topics={covered.map(id => ({ id, title: titles.get(id)! }))}
      // Which topic each question belongs to, so a reloaded round still sorts into topics.
      chapterOf={Object.fromEntries(test.questions.filter(q => covered.includes(q.chapterId)).map(q => [q.id, q.chapterId]))}
      history={test.history}
      hideScores={test.hideScores}
    />
  );
}
