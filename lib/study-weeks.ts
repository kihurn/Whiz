// Pure Mon–Sun weekly study aggregation and formatting helpers. Safe in client and server components.

export type DailyStudyRow = { day: string; ms: number };

export type StudyWeekDay = {
  day: string;
  short: string;
  label: string;
  ms: number;
  minutes: number;
  isToday: boolean;
  isFuture: boolean;
};

export type StudyWeek = {
  start: string;
  end: string;
  label: string;
  rangeLabel: string;
  totalMs: number;
  activeDays: number;
  days: StudyWeekDay[];
};

const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const FULL_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTH_DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function parseUtcDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatUtcDay(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(day: string, delta: number): string {
  const dt = parseUtcDay(day);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return formatUtcDay(dt);
}

// ISO Monday-start week anchor (Mon=0 ... Sun=6).
export function mondayOf(day: string): string {
  const dt = parseUtcDay(day);
  const offsetFromMonday = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - offsetFromMonday);
  return formatUtcDay(dt);
}

export function formatStudyDuration(ms: number): string {
  if (ms <= 0) return '0 min';
  const totalMinutes = Math.round(ms / 60_000);
  if (totalMinutes === 0) return '< 1 min';
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

function weekLabel(offset: number, rangeLabel: string): string {
  if (offset === 0) return 'This week';
  if (offset === 1) return 'Last week';
  return rangeLabel;
}

function buildWeekDays(start: string, today: string, byDay: Map<string, number>) {
  let totalMs = 0;
  let activeDays = 0;
  const days: StudyWeekDay[] = [];
  for (let i = 0; i < 7; i++) {
    const day = addDays(start, i);
    const ms = byDay.get(day) ?? 0;
    totalMs += ms;
    if (ms > 0) activeDays++;
    days.push({
      day,
      short: SHORT_DAYS[i],
      label: FULL_DAYS[i],
      ms,
      minutes: ms > 0 ? Math.round(ms / 60_000) : 0,
      isToday: day === today,
      isFuture: day > today,
    });
  }
  return { totalMs, activeDays, days };
}

export function buildStudyWeeks(daily: DailyStudyRow[], today: string, count = 12): StudyWeek[] {
  const byDay = new Map<string, number>();
  for (const row of daily) {
    if (!row.day || row.ms <= 0) continue;
    byDay.set(row.day, (byDay.get(row.day) ?? 0) + row.ms);
  }

  const currentMonday = mondayOf(today);
  const totalWeeks = Math.max(1, count);
  const weeks: StudyWeek[] = [];

  for (let offset = totalWeeks - 1; offset >= 0; offset--) {
    const start = addDays(currentMonday, -offset * 7);
    const end = addDays(start, 6);
    const rangeLabel = `${MONTH_DAY.format(parseUtcDay(start))} – ${MONTH_DAY.format(parseUtcDay(end))}`;
    const { totalMs, activeDays, days } = buildWeekDays(start, today, byDay);
    weeks.push({ start, end, label: weekLabel(offset, rangeLabel), rangeLabel, totalMs, activeDays, days });
  }

  return weeks;
}
