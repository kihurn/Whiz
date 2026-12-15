import Link from 'next/link';
import { InstallNudge } from '@/components/install-nudge';
import { WhizMascot } from '@/components/whiz-mascot';
import { requireUser } from '@/lib/auth/server';
import { listSubjects, loadPath, loadSettings } from '@/lib/db';
import { minutesLeft } from '@/lib/goal';
import { summarize } from '@/lib/home';

// The subject hub: always shown after sign-in, even with one subject.
export default async function Hub() {
  const user = await requireUser();
  const [subjects, settings] = await Promise.all([listSubjects(user.id), loadSettings(user.id)]);
  const now = new Date();
  const rows = (await Promise.all(subjects.map(async s => {
    const path = await loadPath(user.id, s.id);
    return path && { ...s, ...summarize(path, now) };
  }))).filter(r => r !== null);

  const doneMin = Math.floor(settings.todayMs / 60_000);
  const met = minutesLeft(settings.goalMinutes, settings.todayMs) === 0;
  const pct = Math.min(100, (settings.todayMs / (settings.goalMinutes * 60_000)) * 100);

  return (
    <main className="flex flex-col gap-4 p-4 pt-[calc(16px+env(safe-area-inset-top))]">
      <h1 className="font-(family-name:--font-display) text-[1.6rem] leading-tight font-black">Your subjects</h1>
      <InstallNudge />

      <section className="card flex items-center gap-3 px-4 py-3">
        <div className="flex-1">
          <b>{met ? 'Daily goal done' : `Today: ${doneMin} of ${settings.goalMinutes} min`}</b>
          <div className="progress" role="progressbar" aria-label="Today's study" aria-valuemin={0} aria-valuemax={settings.goalMinutes} aria-valuenow={Math.min(doneMin, settings.goalMinutes)}>
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>
        {met && <WhizMascot pose="cheerful" prop="mug" size={72} />}
      </section>

      {rows.length === 0 && <p className="sub text-center">No subjects yet.</p>}
      <ul className="flex flex-col gap-4">
        {rows.map(r => (
          <li key={r.id}>
            <Link href={`/path/${r.id}`} className="subject">
              <b className="block font-(family-name:--font-display) text-lg leading-snug">{r.name}</b>
              <span className="sub block text-sm">{r.mastered} of {r.total} stages mastered</span>
              <span className="progress block" role="progressbar" aria-label="Stages mastered" aria-valuemin={0} aria-valuemax={r.total} aria-valuenow={r.mastered}>
                <i style={{ width: `${r.total ? (r.mastered / r.total) * 100 : 0}%` }} />
              </span>
              <span className="sub mt-2 block text-sm">
                {r.total} {r.total === 1 ? 'stage' : 'stages'}
                {r.refresh > 0 && ` · ${r.refresh === 1 ? '1 stage is' : `${r.refresh} stages are`} ready for a light refresh`}
              </span>
              <span className="go">{r.started > 0 ? 'Continue' : 'Start'}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
