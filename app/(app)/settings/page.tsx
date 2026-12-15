import { requireUser } from '@/lib/auth/server';
import { BackLink } from '@/components/back-link';
import { ReminderCard } from '@/components/reminder-card';
import { loadReminderSlot, loadSettings } from '@/lib/db';
import { GOALS } from '@/lib/goal';
import { SignOutForm } from '@/components/sign-out-form';
import { saveSettingsAction } from './actions';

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
        <h1 className="text-[1.15rem]">Settings</h1>
      </div>
      <form action={saveSettingsAction} className="flex flex-col gap-4">
        <fieldset className="card flex flex-col gap-1 px-4 py-3">
          <legend className="sr-only">Daily goal</legend>
          <b>Daily goal</b>
          {GOALS.map(g => (
            <label key={g.minutes} className="flex min-h-11 items-center gap-3">
              <input type="radio" name="goal" value={g.minutes} defaultChecked={g.minutes === s.goalMinutes} className="size-5" />
              <span>{g.name}</span><span className="sub ml-auto">{g.minutes} min a day</span>
            </label>
          ))}
        </fieldset>
        <label className="card flex min-h-11 items-center gap-3 px-4 py-3">
          <input type="checkbox" name="hideScores" defaultChecked={s.hideScores} className="size-5" />
          <span><b>Hide scores</b><br /><small className="sub">Show how it went, without the numbers.</small></span>
        </label>
        <label className="card flex flex-col gap-2 px-4 py-3">
          <b>Time zone</b>
          <select name="timeZone" defaultValue={s.timeZone} className="min-h-11 rounded-xl border-2 border-(--border-default) bg-(--bg-surface) px-2">
            {zones.map(z => <option key={z} value={z}>{z.replaceAll('_', ' ')}</option>)}
          </select>
        </label>
        <button type="submit" className="btn primary">Save</button>
      </form>
      <ReminderCard vapidKey={vapidKey} slot={slot} />
      <SignOutForm className="btn" />
    </main>
  );
}
