'use server';

import { redirect } from 'next/navigation';
import { endSession, requireUser } from '@/lib/auth/server';
import { isUuid, saveStudyTime } from '@/lib/db';

export async function signOut() {
  await requireUser();
  await endSession();
  redirect('/login');
}

// Called by useStudyTime. Sending the same round again is safe: the larger total wins.
export async function logStudy(id: string, ms: number) {
  const user = await requireUser();
  if (!isUuid(id) || !Number.isFinite(ms)) return;
  await saveStudyTime(user.id, id, Math.min(14_400_000, Math.max(0, Math.round(ms))));
}
