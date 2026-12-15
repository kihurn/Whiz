export type Status = 'not-started' | 'learning' | 'getting-there' | 'mastered' | 'refresh';

export const MASTER_CLEARS = 3;
export const REFRESH_DAYS = 21;

export function stageStatus(clears: Date[], now: Date, timeZone: string): Status {
  if (clears.length === 0) return 'not-started';
  if (clears.length === 1) return 'learning';

  const format = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  // Counts local calendar days, so daylight saving and the time of day do not matter.
  const localDay = (date: Date) => {
    const parts = Object.fromEntries(format.formatToParts(date).map(part => [part.type, Number(part.value)]));
    return Date.UTC(parts.year, parts.month - 1, parts.day) / 86_400_000;
  };
  const days = clears.map(localDay);

  if (clears.length < MASTER_CLEARS || new Set(days).size < 2) return 'getting-there';
  return localDay(now) - Math.max(...days) >= REFRESH_DAYS ? 'refresh' : 'mastered';
}

// The stage status just before and just after one clear, however late it is read again.
// A clear made at the same instant as `at` is that round's own.
export function statusAround(clears: Date[], at: Date, timeZone: string) {
  const before = clears.filter(clear => clear < at);
  const after = clears.filter(clear => clear <= at);
  return { before: stageStatus(before, at, timeZone), status: stageStatus(after, at, timeZone), clears: after.length };
}
