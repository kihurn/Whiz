import { requireUser } from '@/lib/auth/server';
import { QuizSync } from './quiz-sync';

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await requireUser();
  return (
    <>
      {children}
      <QuizSync userId={user.id} />
    </>
  );
}
