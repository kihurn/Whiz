import Image from 'next/image';
import { requireUser } from '@/lib/auth/server';
import { BackLink } from '@/components/back-link';
import { ReminderCard } from '@/components/reminder-card';
import { WeeklyStudy } from '@/components/weekly-study';
import { listSubjects, loadDailyStudy, loadPath, loadReminderSlot, loadSettings, loadStudyDays } from '@/lib/db';
import { localDay } from '@/lib/goal';
import { vapidDetails } from '@/lib/push';
import { summarize } from '@/lib/home';
import { studyDays } from '@/lib/study-days';
import { buildStudyWeeks } from '@/lib/study-weeks';
import { SignOutForm } from '@/components/sign-out-form';
import { SettingsForm } from './settings-form';

export default async function Settings() {
  const user = await requireUser();
  const [s, slot, days, dailyStudy, subjects] = await Promise.all([
    loadSettings(user.id),
    loadReminderSlot(user.id),
    loadStudyDays(user.id),
    loadDailyStudy(user.id, 12),
    listSubjects(),
  ]);
  const now = new Date();
  const today = localDay(now, s.timeZone);
  const paths = (await Promise.all(subjects.map(subject => loadPath(user.id, subject.id)))).filter(path => path !== null);
  const stages = paths.reduce((sum, path) => { const r = summarize(path, now); return { total: sum.total + r.total, mastered: sum.mastered + r.mastered }; }, { total: 0, mastered: 0 });
  const week = studyDays(days, today);
  const studyWeeks = buildStudyWeeks(dailyStudy, today, 12);
  const doneMin = Math.floor(s.todayMs / 60_000);
  // Server-only env: the public key reaches the browser as a prop, and only when push can really be sent.
  const vapidKey = vapidDetails()?.publicKey ?? null;
  const zones = Intl.supportedValuesOf('timeZone');
  if (!zones.includes(s.timeZone)) zones.unshift(s.timeZone);
  return (
    <main className="desk-wide flex flex-col gap-4 p-4 pt-[calc(10px+env(safe-area-inset-top))] pb-6">
      <div className="flex items-center gap-3">
        <BackLink href="/" label="Back to subjects" />
        <Image src="/mascot/head.png" alt="" width={56} height={56} className="size-14 flex-none rounded-full border-2 border-(--border-default) bg-white object-contain" />
        <div className="min-w-0 flex-1">
          <h1 className="text-[1.2rem] leading-tight">Profile &amp; settings</h1>
          <p className="sub truncate text-sm font-semibold">{user.email}</p>
        </div>
      </div>

      <div className="desk-cols flex flex-col gap-4">
      <section className="card px-4 py-3" aria-labelledby="stat-today">
        <div className="flex items-baseline justify-between gap-2"><h2 id="stat-today" className="text-base">Today</h2><span className="sub text-sm tabular-nums">{doneMin} of {s.goalMinutes} min</span></div>
        <div className="progress" role="progressbar" aria-labelledby="stat-today" aria-valuemin={0} aria-valuemax={s.goalMinutes} aria-valuenow={Math.min(doneMin, s.goalMinutes)}>
          <i style={{ width: `${Math.min(100, (s.todayMs / (s.goalMinutes * 60_000)) * 100)}%` }} />
        </div>
      </section>

      <WeeklyStudy weeks={studyWeeks} goalMinutes={s.goalMinutes} />

      {week.ever && (
        <section className="card px-4 py-3" aria-labelledby="stat-days">
          <h2 id="stat-days" className="text-base">Study days</h2>
          <p className="mt-1"><b>{week.week === 1 ? '1 day' : `${week.week} days`} in the last 7</b></p>
          {week.gap && <p className="sub mt-1 text-sm">Missed a day? That is fine. Pick up where you left off.</p>}
        </section>
      )}
      {stages.total > 0 && (
        <section className="card px-4 py-3" aria-labelledby="stat-mastery">
          <div className="flex items-baseline justify-between gap-2"><h2 id="stat-mastery" className="text-base">Overall mastery</h2><span className="sub text-sm tabular-nums">{stages.mastered} of {stages.total} stages</span></div>
          <div className="progress" role="progressbar" aria-labelledby="stat-mastery" aria-valuemin={0} aria-valuemax={stages.total} aria-valuenow={stages.mastered}>
            <i style={{ width: `${(stages.mastered / stages.total) * 100}%` }} />
          </div>
        </section>
      )}

      <SettingsForm initial={{ goal: s.goalMinutes, hideScores: s.hideScores, timeZone: s.timeZone }} zones={zones} />
      <ReminderCard userId={user.id} vapidKey={vapidKey} slot={slot} />
      <SignOutForm className="btn" />
      </div>
    </main>
  );
}
