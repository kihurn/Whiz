'use server';

import { redirect } from 'next/navigation';
import { isAllowedEmail, validTimeZone } from '@/lib/allow';
import { auth, endSession } from '@/lib/auth/server';
import { saveUser } from '@/lib/db';

export type LoginState = { email: string; error?: string };

// One message for a wrong password and an unlisted email, so the list stays private.
const NO_MATCH = "That email and password didn't match. Please try again.";
const UNAVAILABLE = "Sign in isn't available right now. Please try again in a moment.";

export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get('email') ?? '').trim();
  const password = String(form.get('password') ?? '');
  if (!isAllowedEmail(email, process.env.ALLOWED_EMAILS)) return { email, error: NO_MATCH };

  const { data, error } = await auth().signIn.email({ email, password });
  if (error || !data?.user) {
    const busy = !error || error.status === 429 || error.status >= 500;
    return { email, error: busy ? UNAVAILABLE : NO_MATCH };
  }

  try {
    await saveUser(data.user.id, validTimeZone(form.get('timezone')));
  } catch (cause) {
    console.error(cause);
    await endSession(); // later writes need the users row
    return { email, error: UNAVAILABLE };
  }
  redirect('/');
}
