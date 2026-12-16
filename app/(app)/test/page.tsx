import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/server';
import { isUuid, loadTestPool } from '@/lib/db';
import { selectAcross } from '@/lib/selection';
import { coveredChapters, FINAL_SIZE, TEST_SIZE } from '@/lib/test-block';
import { TestPlayer } from './test-player';

type Params = { subject?: string | string[]; block?: string | string[]; final?: string | string[] };

export default async function TestPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser();
  const { subject, block, final } = await searchParams;
  const subjectId = isUuid(subject) ? subject.toLowerCase() : null;
  const isFinal = final === '1';
  const blockNo = typeof block === 'string' && /^\d{1,3}$/.test(block) ? Number(block) : null;
  const which = isFinal ? 'final' : blockNo;
  const test = subjectId && which !== null ? await loadTestPool(user.id, subjectId, which) : null;
  if (!subjectId || !test) redirect('/');
  const ids = test.path.chapters.map(chapter => chapter.id);
  const covered = which === null ? null : coveredChapters(ids, which);
  if (!covered) redirect(`/path/${subjectId}`);

  // Dealt here; the player shuffles options from its session id. The player keeps what it starts with, so a later refresh cannot swap it.
  const dealt = selectAcross(
    covered.map(id => test.questions.filter(q => q.chapterId === id)),
    isFinal ? FINAL_SIZE : TEST_SIZE,
    test.seen,
  ).map(q => ({ id: q.id, prompt: q.prompt, options: q.options, correct: q.correct, explanation: q.explanation, multi: q.multi, difficulty: q.difficulty }));
  const titles = new Map(test.path.chapters.map(chapter => [chapter.id, chapter.title]));

  return (
    <TestPlayer
      key={`${subjectId}:${which}`}
      userId={user.id}
      subjectId={subjectId}
      block={isFinal ? null : blockNo}
      title={isFinal ? 'Final: all stages' : `Test: stages ${ids.indexOf(covered[0]) + 1} to ${ids.indexOf(covered.at(-1)!) + 1}`}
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
