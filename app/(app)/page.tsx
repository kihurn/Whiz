import Link from 'next/link';
import { InstallNudge } from '@/components/install-nudge';
import { WhizMascot } from '@/components/whiz-mascot';
import { requireUser } from '@/lib/auth/server';
import { listSubjects, loadPath, loadSettings } from '@/lib/db';
import { minutesLeft } from '@/lib/goal';
import { summarize } from '@/lib/home';

export default async function Home() {
  const user = await requireUser();
  const [subjects, settings] = await Promise.all([listSubjects(user.id), loadSettings(user.id)]);
  const now = new Date();
  const rows = (await Promise.all(subjects.map(async s => {
    const path = await loadPath(user.id, s.id);
    return path && { ...s, ...summarize(path, now) };
  }))).filter(r => r !== null);

  if (rows.length === 0) {
    return <main className="flex flex-1 flex-col items-center justify-center p-6"><p className="sub">No subjects yet.</p></main>;
  }

  const total = rows.reduce((n, r) => n + r.total, 0);
  const mastered = rows.reduce((n, r) => n + r.mastered, 0);
  const refresh = rows.reduce((n, r) => n + r.refresh, 0);
  // The first subject with something left to do; otherwise its path.
  const target = rows.find(r => r.next);
  const nextHref = target?.next ? `/quiz?chapter=${target.next}` : `/path/${rows[0].id}`;

  const doneMin = Math.floor(settings.todayMs / 60_000);
  const met = minutesLeft(settings.goalMinutes, settings.todayMs) === 0;
  const pct = Math.min(100, (settings.todayMs / (settings.goalMinutes * 60_000)) * 100);

  return (
    <main className="flex flex-col gap-4 p-4">
      <section className="card px-4 py-5">
        <p className="font-(family-name:--font-display) text-[2rem] leading-tight font-black">{mastered} of {total} stages mastered</p>
        <div className="progress" role="progressbar" aria-label="Stages mastered" aria-valuemin={0} aria-valuemax={total} aria-valuenow={mastered}>
          <i style={{ width: `${total ? (mastered / total) * 100 : 0}%` }} />
        </div>
        {refresh > 0 && (
          <p className="sub mt-3">
            {refresh === 1 ? '1 stage is' : `${refresh} stages are`} ready for a light refresh.{' '}
            <Link href={`/path/${(rows.find(r => r.refresh) ?? rows[0]).id}`} className="underline">See the path</Link>
          </p>
        )}
      </section>

      <Link href={nextHref} className="btn primary">{target?.next ? 'Next step' : 'Open the path'}</Link>

      <section className="card flex items-center gap-3 px-4 py-3">
        <div className="flex-1">
          <b>{met ? 'Daily goal done' : `Today: ${doneMin} of ${settings.goalMinutes} min`}</b>
          <div className="progress" role="progressbar" aria-label="Today's study" aria-valuemin={0} aria-valuemax={settings.goalMinutes} aria-valuenow={Math.min(doneMin, settings.goalMinutes)}>
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>
        {met && <WhizMascot pose="cheerful" prop="mug" size={72} />}
      </section>

      <InstallNudge />

      {rows.length > 1 && (
        <ul className="flex flex-col gap-2">
          {rows.map(r => (
            <li key={r.id}>
              <Link href={`/path/${r.id}`} className="card flex min-h-14 items-center justify-between gap-3 px-4 py-3">
                <b>{r.name}</b>
                <span className="sub text-sm">{r.mastered} of {r.total} mastered{r.refresh > 0 && ` · ${r.refresh} to refresh`}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
