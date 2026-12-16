import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/server';
import { isUuid, loadRotation, loadStage } from '@/lib/db';
import { openStages, stageIndexInChapter } from '@/lib/path';
import { stageStatus } from '@/lib/progress';
import { Quiz } from './quiz';

export default async function QuizPage({ searchParams }: { searchParams: Promise<{ chapter?: string | string[] }> }) {
  const user = await requireUser();
  const { chapter } = await searchParams;
  const chapterId = isUuid(chapter) ? chapter.toLowerCase() : null;
  const stage = chapterId ? await loadStage(user.id, chapterId) : null;
  if (!chapterId || !stage) redirect('/');
  if (!openStages(stage.path).has(chapterId)) redirect(`/path/${stage.subjectId}`);

  const { seen, hideScores } = await loadRotation(user.id, chapterId);
  const clears = stage.path.progress.find(row => row.chapterId === chapterId)?.clears ?? [];
  const stageIndex = stageIndexInChapter(stage.path.chapters, chapterId);

  return (
    <Quiz
      key={chapterId}
      userId={user.id}
      chapterId={chapterId}
      title={stage.title}
      backHref={`/path/${stage.subjectId}`}
      questions={stage.questions}
      seen={seen}
      stageIndex={stageIndex}
      status={stageStatus(clears, new Date(), stage.path.timeZone)}
      clears={clears.length}
      hideScores={hideScores}
    />
  );
}
