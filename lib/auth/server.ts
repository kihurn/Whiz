import 'server-only';
import { createNeonAuth } from '@neon/auth/next/server';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { connection } from 'next/server';
import { isAllowedEmail } from '../allow.ts';
import { isOwnerEmail } from '../owner.ts';

// Created per call: createNeonAuth throws without the secret, which would break the build.
export function auth() {
  return createNeonAuth({
    baseUrl: process.env.NEON_AUTH_BASE_URL!,
    cookies: { secret: process.env.NEON_AUTH_COOKIE_SECRET!, sameSite: 'none' },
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
    if (name.startsWith('__Secure-neon-auth')) store.set(name, '', { maxAge: 0, path: '/', secure: true, sameSite: 'none' });
  }
}

// Route handlers: the signed-in, allowed user, or null. A route answers 401 itself; it cannot redirect a fetch.
export async function getAllowedUser() {
  await connection();
  const { data } = await auth().getSession();
  if (!data?.user || !isAllowedEmail(data.user.email, process.env.ALLOWED_EMAILS)) return null;
  return data.user;
}

// Server actions and route handlers that only the owner may run: the allowed user whose email is an owner email, or null.
// Review, Manage sources, edit and delete call this on every request; hiding a button is never the gate.
export async function getOwner() {
  const user = await getAllowedUser();
  return user && isOwnerEmail(user.email, process.env.GENERATOR_EMAILS, process.env.SEED_OWNER_EMAIL) ? user : null;
}

// Pages: the owner, or a 404 for anyone else.
export async function requireOwner() {
  const user = await getOwner();
  if (!user) notFound();
  return user;
}

// For pages that show owner controls to the owner only.
export function isOwner(email: string) {
  return isOwnerEmail(email, process.env.GENERATOR_EMAILS, process.env.SEED_OWNER_EMAIL);
}
