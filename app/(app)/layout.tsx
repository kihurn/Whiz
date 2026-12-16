import { AppNav } from '@/components/app-nav';
import { IntroSound } from '@/components/intro-sound';
import { requireUser } from '@/lib/auth/server';
import { listSubjects } from '@/lib/db';
import { QuizSync } from './quiz-sync';

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await requireUser();
  const subjects = await listSubjects(user.id);
  return (
    <>
      {children}
      <AppNav subjects={subjects} />
      <QuizSync userId={user.id} />
      <IntroSound />
    </>
  );
}