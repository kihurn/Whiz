import type { NextRequest } from 'next/server';
import { claimReminderDay, loadReminderCandidates, loadSubscriptions, releaseReminderDay, type ReminderSlot } from '@/lib/db';
import { sendPush, vapidDetails } from '@/lib/push';
import { cronAuthorized, reminderText } from '@/lib/remind';

const SLOTS: string[] = ['morning', 'afternoon', 'evening'];

// Called by Vercel cron with `Authorization: Bearer ${CRON_SECRET}`. proxy.ts lets /api/cron through, so this checks itself.
export async function GET(request: NextRequest) {
  if (!cronAuthorized(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return new Response(null, { status: 401 });
  }
  const slot = request.nextUrl.searchParams.get('slot');
  if (!slot || !SLOTS.includes(slot)) return new Response(null, { status: 400 });
  const details = vapidDetails();
  if (!details) return Response.json({ error: 'not configured' }, { status: 503 });

  const counts = { users: 0, claimed: 0, sent: 0, gone: 0, failed: 0 };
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
      const results = await Promise.all(subs.filter(s => s.user_id === c.id).map(s => sendPush(s, text, details)));
      for (const result of results) counts[result]++;
      if (!results.includes('sent')) await releaseReminderDay(c.id, c.today); // nothing went out, so a later run may try
    } catch {
      counts.failed++;
    }
  }));

  console.log('remind', slot, JSON.stringify(counts)); // counts only: no endpoints, keys or ids
  return Response.json(counts);
}
