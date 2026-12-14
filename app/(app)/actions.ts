'use server';

import { redirect } from 'next/navigation';
import { endSession, requireUser } from '@/lib/auth/server';

export async function signOut() {
  await requireUser();
  await endSession();
  redirect('/login');
}
