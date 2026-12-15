'use server';

import { revalidatePath } from 'next/cache';
import { validTimeZone } from '@/lib/allow';
import { requireUser } from '@/lib/auth/server';
import { saveSettings } from '@/lib/db';
import { GOALS } from '@/lib/goal';

export async function saveSettingsAction(formData: FormData) {
  const user = await requireUser();
  const timeZone = validTimeZone(formData.get('timeZone'));
  const goal = GOALS.find(g => String(g.minutes) === formData.get('goal'));
  if (!timeZone || !goal) return;
  await saveSettings(user.id, { hideScores: formData.get('hideScores') === 'on', timeZone, goalMinutes: goal.minutes });
  revalidatePath('/', 'layout'); // Home, every path, and the quiz screens that read hide_scores
}
