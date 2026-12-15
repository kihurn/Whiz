import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/server';
import { firstSubjectId } from '@/lib/db';
import { signOut } from './actions';

// Stands in until the Home screen exists.
export default async function Home() {
  const user = await requireUser();
  const subjectId = await firstSubjectId(user.id);
  if (subjectId) redirect(`/path/${subjectId}`);
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
      <h1>Whiz</h1>
      <p className="sub">No subjects yet.</p>
      <form action={signOut}>
        <button type="submit" className="btn">Sign out</button>
      </form>
    </main>
  );
}
