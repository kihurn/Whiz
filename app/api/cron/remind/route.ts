import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { sendNotification } from 'web-push';
import {
  claimReminderDay, dropSubscription, loadReminderCandidates, loadSubscriptions, type ReminderSlot,
} from '@/lib/db';
import { reminderText } from '@/lib/remind';

const SLOTS: string[] = ['morning', 'afternoon', 'evening'];

// Hash first so the compare runs on equal lengths and never leaks the secret's length.
function sameSecret(given: string, secret: string): boolean {
  const h = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(h(given), h(secret));
}

// Called by Vercel cron with `Authorization: Bearer ${CRON_SECRET}`. proxy.ts lets /api/cron through, so this checks itself.
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !sameSecret(request.headers.get('authorization') ?? '', `Bearer ${secret}`)) {
    return new Response(null, { status: 401 });
  }
  const slot = request.nextUrl.searchParams.get('slot');
  if (!slot || !SLOTS.includes(slot)) return new Response(null, { status: 400 });
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env;
  if (!publicKey || !privateKey || !subject) return Response.json({ error: 'not configured' }, { status: 503 });

  const counts = { users: 0, claimed: 0, sent: 0, removed: 0, failed: 0 };
  const candidates = await loadReminderCandidates(slot as ReminderSlot);
  counts.users = candidates.length;
  const subs = candidates.length ? await loadSubscriptions(candidates.map(c => c.id)) : [];

  await Promise.all(candidates.map(async c => {
    try {
      if (c.last_reminded_on === c.today) return;
      const text = reminderText({
        goalMinutes: c.daily_goal_minutes, todayMs: c.today_ms, lastStudyDay: c.last_study_day,
        joinedDay: c.joined_day, today: c.today,
      });
      if (!text) return; // nothing to say: leave the day unclaimed
      if (!(await claimReminderDay(c.id, c.today))) return; // a repeated run sends nothing
      counts.claimed++;
      const payload = JSON.stringify({ title: 'Whiz', body: text, url: '/' });
      await Promise.all(subs.filter(s => s.user_id === c.id).map(async s => {
        try {
          await sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payload,
            { TTL: 3600, timeout: 8000, vapidDetails: { subject, publicKey, privateKey } },
          );
          counts.sent++;
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            counts.removed++;
            await dropSubscription(s.endpoint);
          } else counts.failed++;
        }
      }));
    } catch {
      counts.failed++;
    }
  }));

  console.log('remind', slot, JSON.stringify(counts)); // counts only: no endpoints, keys or ids
  return Response.json(counts);
}
