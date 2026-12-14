import { requireUser } from '@/lib/auth/server';
import { signOut } from './actions';

export default async function Home() {
  await requireUser();
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
      <h1 className="text-3xl font-semibold">Whiz</h1>
      <form action={signOut}>
        <button type="submit" className="min-h-11 rounded-lg border px-4">
          Sign out
        </button>
      </form>
    </main>
  );
}
