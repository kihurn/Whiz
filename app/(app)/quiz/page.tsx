import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/server';
import { isUuid, loadRotation, loadStage } from '@/lib/db';
import { openStages } from '@/lib/path';
import { stageStatus } from '@/lib/progress';
import { STAGE_SIZE } from '@/lib/round';
import { selectQuestions } from '@/lib/selection';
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
  // Dealt here; the player shuffles options from its session id. The player keeps what it starts with, so a later refresh cannot swap it.
  const questions = selectQuestions(stage.questions, STAGE_SIZE, seen).map(q => ({
    id: q.id, prompt: q.prompt, options: q.options, correct: q.correct, explanation: q.explanation,
    multi: q.multi, difficulty: q.difficulty, source: q.source,
  }));

  return (
    <Quiz
      key={chapterId}
      userId={user.id}
      chapterId={chapterId}
      title={stage.title}
      backHref={`/path/${stage.subjectId}`}
      questions={questions}
      status={stageStatus(clears, new Date(), stage.path.timeZone)}
      clears={clears.length}
      hideScores={hideScores}
    />
  );
}
