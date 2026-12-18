'use client';

import { useState } from 'react';
import { formatStudyDuration, type StudyWeek } from '@/lib/study-weeks';

function formatReadout(day: StudyWeek['days'][number]): string {
  if (day.ms <= 0) return '';
  if (day.minutes === 0) return '<1m';
  return `${day.minutes}m`;
}

function barColorClass(day: StudyWeek['days'][number], hitGoal: boolean): string {
  if (day.ms > 0) {
    return hitGoal
      ? 'border border-(--green-lip) bg-(--green-primary)'
      : 'border border-(--green-border) bg-(--green-primary)/80';
  }
  return day.isFuture ? 'bg-(--bg-surface-subtle)/60' : 'bg-(--border-default)/70';
}

export function WeeklyStudy({ weeks, goalMinutes }: Readonly<{ weeks: StudyWeek[]; goalMinutes: number }>) {
  const [index, setIndex] = useState(Math.max(0, weeks.length - 1));
  const week = weeks[index];
  if (!week) return null;

  const canPrev = index > 0;
  const canNext = index < weeks.length - 1;
  const maxDayMinutes = Math.max(goalMinutes, 10, ...week.days.map(d => (d.ms > 0 ? Math.max(1, d.minutes) : 0)));
  const goalPct = goalMinutes > 0 ? Math.min(100, Math.round((goalMinutes / maxDayMinutes) * 100)) : 0;

  return (
    <section className="card px-4 py-3.5" aria-labelledby="stat-weekly">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 id="stat-weekly" className="text-base leading-tight">Weekly study</h2>
          <p className="sub text-xs">{week.label}{week.label !== week.rangeLabel ? ` · ${week.rangeLabel}` : ''}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIndex(i => Math.max(0, i - 1))}
            disabled={!canPrev}
            aria-label="Previous week"
            className="grid size-11 place-items-center rounded-xl border-2 border-(--border-default) bg-white text-(--ink-primary) shadow-[0_2px_0_var(--border-lip)] transition-transform active:translate-y-0.5 active:shadow-none disabled:opacity-40 disabled:shadow-none disabled:active:translate-y-0"
          >
            <svg viewBox="0 0 24 24" className="block size-5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14.5 5.5 8 12l6.5 6.5" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => setIndex(i => Math.min(weeks.length - 1, i + 1))}
            disabled={!canNext}
            aria-label="Next week"
            className="grid size-11 place-items-center rounded-xl border-2 border-(--border-default) bg-white text-(--ink-primary) shadow-[0_2px_0_var(--border-lip)] transition-transform active:translate-y-0.5 active:shadow-none disabled:opacity-40 disabled:shadow-none disabled:active:translate-y-0"
          >
            <svg viewBox="0 0 24 24" className="block size-5" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />
            </svg>
          </button>
        </div>
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-3 rounded-xl bg-(--bg-surface-subtle) px-3 py-2.5 tabular-nums">
        <div>
          <span className="sub block text-[11px] font-bold tracking-wide uppercase">Week total</span>
          <b className="font-(family-name:--font-display) text-lg font-extrabold">{formatStudyDuration(week.totalMs)}</b>
        </div>
        <div className="text-right">
          <span className="sub block text-[11px] font-bold tracking-wide uppercase">Active days</span>
          <b className="font-(family-name:--font-display) text-base font-extrabold">{week.activeDays} of 7</b>
        </div>
      </div>

      <div className="relative mt-4">
        <div className="grid h-32 grid-cols-7 items-end gap-2">
          {goalMinutes > 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-0 left-0 border-t border-dashed border-(--border-lip)"
              style={{ bottom: `calc(22px + ${(goalPct / 100) * 86}px)` }}
            />
          )}
          {week.days.map(d => {
            const effectiveMins = d.ms > 0 ? Math.max(1, d.minutes) : 0;
            const barPx = effectiveMins > 0 ? Math.max(8, Math.round((effectiveMins / maxDayMinutes) * 86)) : 4;
            const readout = formatReadout(d);
            const hitGoal = goalMinutes > 0 && d.minutes >= goalMinutes;
            return (
              <div
                key={d.day}
                className="flex flex-col items-center gap-1"
                aria-label={`${d.label}: ${formatStudyDuration(d.ms)}`}
              >
                <span className="min-h-4 text-[11px] font-bold tabular-nums text-(--ink-secondary)">
                  {readout}
                </span>
                <div className="flex h-[86px] w-full items-end justify-center">
                  <div
                    className={`w-full max-w-7 rounded-t-lg transition-all duration-300 ${barColorClass(d, hitGoal)}`}
                    style={{ height: `${barPx}px` }}
                  />
                </div>
                <span
                  className={[
                    'text-[11px] font-bold',
                    d.isToday ? 'rounded-md bg-(--green-tint) px-1.5 text-(--green-ink)' : 'text-(--ink-secondary)',
                  ].join(' ')}
                >
                  {d.short}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
