'use server';

import { revalidatePath } from 'next/cache';
import { validTimeZone } from '@/lib/allow';
import { requireUser } from '@/lib/auth/server';
import { deleteSubscription, loadSubscriptions, saveReminderSlot, saveSettings, saveSubscription } from '@/lib/db';
import { GOALS } from '@/lib/goal';
import { sendPush, vapidDetails } from '@/lib/push';
import { isPushEndpoint } from '@/lib/remind';

// Called on every change of a setting (there is no Save button). False when nothing was stored.
export async function saveSettingsAction(input: unknown): Promise<boolean> {
  const user = await requireUser();
  const { goal, hideScores, timeZone: zone } = (input ?? {}) as { goal?: unknown; hideScores?: unknown; timeZone?: unknown };
  const timeZone = validTimeZone(zone);
  const chosen = GOALS.find(g => g.minutes === goal);
  if (!timeZone || !chosen || typeof hideScores !== 'boolean') return false;
  await saveSettings(user.id, { hideScores, timeZone, goalMinutes: chosen.minutes });
  revalidatePath('/', 'layout'); // Home, every path, and the quiz screens that read hide_scores
  return true;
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

// Whether this user's reminders still go to this device.
export async function isSubscribedAction(endpoint: unknown): Promise<boolean> {
  const user = await requireUser();
  return (await loadSubscriptions([user.id])).some(s => s.endpoint === endpoint);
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

// Sends one reminder now to this device only, so she can see that it arrives.
export async function testReminderAction(endpoint: unknown): Promise<'sent' | 'gone' | 'failed'> {
  const user = await requireUser();
  const details = vapidDetails();
  const sub = (await loadSubscriptions([user.id])).find(s => s.endpoint === endpoint);
  if (!sub) return 'gone';
  return details ? sendPush(sub, 'Reminders work on this device.', details) : 'failed';
}
