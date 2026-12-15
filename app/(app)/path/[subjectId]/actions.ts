'use server';

import { notFound, redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/server';
import { isUuid, skipChapter } from '@/lib/db';

export async function skipAhead(form: FormData) {
  const user = await requireUser();
  const chapterId = form.get('chapter');
  if (!isUuid(chapterId) || !(await skipChapter(user.id, chapterId))) notFound();
  redirect(`/quiz?chapter=${chapterId}`);
}
