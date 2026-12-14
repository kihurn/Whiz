import { redirect } from 'next/navigation';
import { isAllowedEmail } from '@/lib/allow';
import { auth, endSession } from '@/lib/auth/server';

// Where requireUser sends a session that is not on the list.
export async function GET() {
  const { data, error } = await auth().getSession();
  if (error) redirect('/login'); // cannot tell who this is, so keep the session
  // A link from another site must not sign the learner out.
  if (data?.user && isAllowedEmail(data.user.email, process.env.ALLOWED_EMAILS)) redirect('/');
  await endSession();
  redirect('/login');
}
