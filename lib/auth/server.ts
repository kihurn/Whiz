import 'server-only';
import { createNeonAuth } from '@neon/auth/next/server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { isAllowedEmail } from '../allow.ts';

// Created per call: createNeonAuth throws without the secret, which would break the build.
export function auth() {
  return createNeonAuth({
    baseUrl: process.env.NEON_AUTH_BASE_URL!,
    cookies: { secret: process.env.NEON_AUTH_COOKIE_SECRET! },
  });
}

// Every page and server action under app/(app) starts here.
export async function requireUser() {
  await connection(); // never prerender a signed-in page
  const { data } = await auth().getSession();
  if (!data?.user) redirect('/login');
  // A page render cannot set cookies, so signing out happens in a route handler.
  if (!isAllowedEmail(data.user.email, process.env.ALLOWED_EMAILS)) redirect('/sign-out');
  return data.user;
}

// Server actions and route handlers only. Works even if Neon cannot be reached.
export async function endSession() {
  try {
    const { error } = await auth().signOut();
    if (error) console.error('signOut', error.status, error.code, error.message);
  } catch (error) {
    console.error(error);
  }
  const store = await cookies();
  for (const { name } of store.getAll()) {
    if (name.startsWith('__Secure-neon-auth')) store.set(name, '', { maxAge: 0, path: '/', secure: true });
  }
}

// Route handlers: the signed-in, allowed user, or null. A route answers 401 itself; it cannot redirect a fetch.
export async function getAllowedUser() {
  await connection();
  const { data } = await auth().getSession();
  if (!data?.user || !isAllowedEmail(data.user.email, process.env.ALLOWED_EMAILS)) return null;
  return data.user;
}
