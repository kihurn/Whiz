import Image from 'next/image';
import Link from 'next/link';
import { InstallNudge } from '@/components/install-nudge';
import { WhizMascot } from '@/components/whiz-mascot';
import { WhizWordmark } from '@/components/whiz-wordmark';
import { requireUser } from '@/lib/auth/server';
import { listSubjects, loadPath, loadSettings } from '@/lib/db';
import { minutesLeft } from '@/lib/goal';
import { summarize } from '@/lib/home';
import { SoundLink } from '@/components/sound-link';

type HubSubjectRow = {
  id: string;
  name: string;
  total: number;
  mastered: number;
  testsPassed: number;
  testTotal: number;
  refresh: number;
  steps: number;
  done: number;
};

function subjectAriaLabel(r: HubSubjectRow): string {
  if (!r.total) return `Open ${r.name}. No stages yet`;
  const testsNote = r.testTotal > 0 ? `, ${r.testsPassed} of ${r.testTotal} tests passed` : '';
  const refreshNote = r.refresh > 0 ? `, ${r.refresh} ready for a refresh` : '';
  return `Open ${r.name}. ${r.mastered} of ${r.total} stages mastered${testsNote}${refreshNote}`;
}

function subjectValueText(r: HubSubjectRow): string {
  const refreshNote = r.refresh > 0 ? `, ${r.refresh} faded needing refresh` : '';
  return `${r.done} of ${r.steps} complete${refreshNote}`;
}

// One line for the greeting card. A quiet day is never a problem: it only says how today stands.
function greeting(subjects: number, goal: number, todayMs: number) {
  if (subjects === 0) return { line: 'Hey! Let\u2019s add your first subject.', sub: 'Tap the green + to start.' };
  const done = Math.floor(todayMs / 60_000);
  if (minutesLeft(goal, todayMs) === 0) return { line: 'Daily goal done. Nice work!', sub: `${done} min today. Any more is a bonus.` };
  if (todayMs > 0) return { line: 'Nice, you have started!', sub: `${done} of ${goal} min today.` };
  return { line: 'Hey! Ready to study a little?', sub: `Even ${Math.min(goal, 10)} minutes helps.` };
}

// The subject hub: always shown after sign-in, even with one subject.
export default async function Hub() {
  const user = await requireUser();
  const [subjects, settings] = await Promise.all([listSubjects(), loadSettings(user.id)]);
  const now = new Date();
  const rows = (await Promise.all(subjects.map(async s => {
    const path = await loadPath(user.id, s.id);
    return path && { ...s, ...summarize(path, now) };
  }))).filter(r => r !== null);

  const { line, sub } = greeting(rows.length, settings.goalMinutes, settings.todayMs);
  const pct = Math.min(100, (settings.todayMs / (settings.goalMinutes * 60_000)) * 100);
  const todayMinutes = Math.min(Math.floor(settings.todayMs / 60_000), settings.goalMinutes);

  return (
    <main className="desk-wide flex flex-col gap-4 p-4 pt-[calc(12px+env(safe-area-inset-top))] pb-10">
      <header className="hubhead flex items-center justify-between">
        <h1 className="m-0 leading-none"><WhizWordmark width={104} /></h1>
        <Link href="/settings" aria-label="Profile and settings" className="grid size-12 place-items-center overflow-hidden rounded-full border-2 border-(--border-default) bg-white shadow-[0_4px_0_var(--border-lip)] active:translate-y-1 active:shadow-none">
          <Image src="/mascot/head.png" alt="" width={48} height={48} className="size-full scale-[1.18] rounded-full object-cover object-[50%_38%]" />
        </Link>
      </header>
      <div className="empty:hidden desk:hidden"><InstallNudge /></div>

      <section className="greet" aria-label="Today">
        <WhizMascot pose="cheerful" size={160} crop={0.7} waveOnly className="hello pointer-events-none" />
        <div className="min-w-0 flex-1">
          <b className="block font-(family-name:--font-display) text-[1.1rem] leading-tight">{line}</b>
          <span className="sub block text-sm">{sub}</span>
          {rows.length > 0 && settings.todayMs > 0 && (
            <progress
              className="progress"
              aria-label="Today's study"
              max={Math.max(1, settings.goalMinutes)}
              value={todayMinutes}
              style={{ '--done-pct': `${pct}%` } as React.CSSProperties}
            />
          )}
        </div>
      </section>

      {rows.length === 0 && (
        <div className="card px-5 py-7 text-center">
          <b className="block font-(family-name:--font-display) text-[1.05rem]">No subjects yet</b>
          <p className="sub text-sm">Add a subject, then your lecture PDFs.</p>
        </div>
      )}
      <ul className="desk-grid flex flex-col gap-4">
        {rows.map((r, i) => {
          const donePct = r.steps > 0 ? (r.done / r.steps) * 100 : 0;
          const duePct = r.steps > 0 ? (r.refresh / r.steps) * 100 : 0;
          return (
            <li key={r.id} className="subject-item" style={{ '--i': Math.min(i, 6) } as React.CSSProperties}>
              <SoundLink
                href={`/path/${r.id}`}
                className="subject"
                aria-label={subjectAriaLabel(r)}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <b className="font-(family-name:--font-display) text-[1.1rem] leading-snug">{r.name}</b>
                  {r.total ? (
                    <span className="sub flex flex-col gap-0.5 text-sm leading-snug tabular-nums">
                      <span>{r.mastered} of {r.total} {r.total === 1 ? 'stage' : 'stages'} mastered</span>
                      {r.testTotal > 0 && (
                        <span>{r.testsPassed} of {r.testTotal} {r.testTotal === 1 ? 'test' : 'tests'} passed</span>
                      )}
                    </span>
                  ) : (
                    <span className="sub text-sm">No stages yet</span>
                  )}
                  {r.total > 0 && (
                    <progress
                      className="progress !mt-0"
                      aria-label={r.testTotal > 0 ? 'Stages mastered and tests passed' : 'Stages mastered'}
                      aria-valuetext={subjectValueText(r)}
                      max={Math.max(1, r.steps)}
                      value={r.done}
                      style={{ '--done-pct': `${donePct}%`, '--due-pct': `${duePct}%` } as React.CSSProperties}
                    />
                  )}
                  {r.refresh > 0 && (
                    <span className="text-xs font-bold text-[#7A4E07]">
                      {r.refresh === 1 ? '1 stage faded — refresh due' : `${r.refresh} stages faded — refresh due`}
                    </span>
                  )}
                </span>
                <span className="play" aria-hidden="true">
                  <svg viewBox="0 0 20 20"><path d="M7 4.5v11l9-5.5z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
                </span>
              </SoundLink>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
