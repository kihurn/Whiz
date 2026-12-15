import { requireUser } from '@/lib/auth/server';
import { BackLink } from '@/components/back-link';
import { ReminderCard } from '@/components/reminder-card';
import { loadReminderSlot, loadSettings } from '@/lib/db';
import { SignOutForm } from '@/components/sign-out-form';
import { SettingsForm } from './settings-form';

export default async function Settings() {
  const user = await requireUser();
  const [s, slot] = await Promise.all([loadSettings(user.id), loadReminderSlot(user.id)]);
  // Server-only env: the public key reaches the browser as a prop, and only when push can really be sent.
  const vapidKey = process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT ? process.env.VAPID_PUBLIC_KEY : null;
  const zones = Intl.supportedValuesOf('timeZone');
  if (!zones.includes(s.timeZone)) zones.unshift(s.timeZone);
  return (
    <main className="flex flex-col gap-4 p-4 pt-[calc(10px+env(safe-area-inset-top))]">
      <div className="flex items-center gap-2">
        <BackLink href="/" label="Back to subjects" />
        <h1 className="text-[1.15rem]">Profile &amp; settings</h1>
      </div>
      <SettingsForm initial={{ goal: s.goalMinutes, hideScores: s.hideScores, timeZone: s.timeZone }} zones={zones} />
      <ReminderCard vapidKey={vapidKey} slot={slot} />
      <SignOutForm className="btn" />
    </main>
  );
}
