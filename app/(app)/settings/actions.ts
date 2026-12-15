'use server';

import { revalidatePath } from 'next/cache';
import { validTimeZone } from '@/lib/allow';
import { requireUser } from '@/lib/auth/server';
import { deleteSubscription, saveReminderSlot, saveSettings, saveSubscription } from '@/lib/db';
import { GOALS } from '@/lib/goal';
import { isPushEndpoint } from '@/lib/remind';

export async function saveSettingsAction(formData: FormData) {
  const user = await requireUser();
  const timeZone = validTimeZone(formData.get('timeZone'));
  const goal = GOALS.find(g => String(g.minutes) === formData.get('goal'));
  if (!timeZone || !goal) return;
  await saveSettings(user.id, { hideScores: formData.get('hideScores') === 'on', timeZone, goalMinutes: goal.minutes });
  revalidatePath('/', 'layout'); // Home, every path, and the quiz screens that read hide_scores
}

const BASE64URL = /^[A-Za-z0-9_-]{8,256}$/;

// subscription: PushSubscription.toJSON() from the browser. Returns false when it is not stored.
export async function subscribeAction(subscription: unknown): Promise<boolean> {
  const user = await requireUser();
  const s = subscription as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  const { p256dh, auth } = s?.keys ?? {};
  if (!isPushEndpoint(s?.endpoint) || typeof p256dh !== 'string' || typeof auth !== 'string'
    || !BASE64URL.test(p256dh) || !BASE64URL.test(auth)) return false;
  await saveSubscription(user.id, new URL(s!.endpoint as string).href, p256dh, auth);
  return true;
}

export async function unsubscribeAction(endpoint: unknown): Promise<void> {
  const user = await requireUser();
  if (typeof endpoint === 'string' && endpoint.length <= 2048) await deleteSubscription(user.id, endpoint);
}

export async function setReminderSlotAction(slot: unknown): Promise<boolean> {
  const user = await requireUser();
  if (slot !== 'morning' && slot !== 'afternoon' && slot !== 'evening') return false;
  await saveReminderSlot(user.id, slot);
  return true;
}
