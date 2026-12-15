import { AppNav } from '@/components/app-nav';
import { requireUser } from '@/lib/auth/server';
import { QuizSync } from './quiz-sync';

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await requireUser();
  return (
    <>
      {children}
      <AppNav />
      <QuizSync userId={user.id} />
    </>
  );
}
