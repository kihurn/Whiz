'use server';

import { redirect } from 'next/navigation';
import { isAllowedEmail, validTimeZone } from '@/lib/allow';
import { auth, endSession } from '@/lib/auth/server';
import { saveUser } from '@/lib/db';

export type LoginState = { email: string; message?: string };

// One message for a wrong password and an unlisted email, so the list stays private.
const NO_MATCH = "That email and password didn't match. Please try again.";
const UNAVAILABLE = "Sign in isn't available right now. Please try again in a moment.";

export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const password = String(form.get('password') ?? '');
  if (!password || !isAllowedEmail(email, process.env.ALLOWED_EMAILS)) {
    return { email, message: NO_MATCH };
  }

  let data: { user?: { id: string } | null } | null = null;
  let authError: { status?: number; code?: string; message?: string } | null = null;
  try {
    const res = await auth().signIn.email({ email, password });
    data = res.data;
    authError = res.error;
  } catch (cause) {
    console.error('signIn exception', cause);
    return { email, message: UNAVAILABLE };
  }

  if (authError || !data?.user) {
    const status = authError?.status ?? 0;
    const busy =
      !authError ||
      status === 429 ||
      status >= 500 ||
      authError.code === 'INVALID_ORIGIN';
    if (busy) console.error('signIn unavailable', status, authError?.code);
    return { email, message: busy ? UNAVAILABLE : NO_MATCH };
  }

  try {
    await saveUser(data.user.id, validTimeZone(form.get('timezone')));
  } catch (cause) {
    console.error(cause);
    await endSession(); // later writes need the users row
    return { email, message: UNAVAILABLE };
  }
  redirect('/');
}
