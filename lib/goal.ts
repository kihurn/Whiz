// Daily goal and reminder rules (docs/design.md, "Daily goal").

export const GOALS = [
  { name: 'Casual', minutes: 10 },
  { name: 'Regular', minutes: 20 },
  { name: 'Serious', minutes: 30 },
  { name: 'Intense', minutes: 40 },
] as const;

export const ITEM_CAP_MS = 90_000;

// Days away that still get the "come back" message. Past the last one: silence.
const AWAY_DAYS = [3, 7, 14];

export function activeMs(itemMs: number[]): number {
  return Math.round(itemMs.reduce((sum, ms) => sum + (ms > 0 ? Math.min(ms, ITEM_CAP_MS) : 0), 0));
}

export function minutesLeft(goalMinutes: number, doneMs: number): number {
  return Math.max(0, Math.ceil((goalMinutes * 60_000 - doneMs) / 60_000));
}

// The calendar day in the learner's time zone, as YYYY-MM-DD.
export function localDay(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

// The text to push now, or null to stay quiet.
// idleDays: days since the last study day (since joining, if none yet).
export function reminder(goalMinutes: number, todayMs: number, idleDays: number): string | null {
  const left = minutesLeft(goalMinutes, todayMs);
  if (left === 0) return null;
  const minutes = left === 1 ? '1 minute' : `${left} minutes`;
  if (todayMs > 0) return `${minutes} to go today.`;
  if (idleDays <= 2) return `${minutes} whenever you're ready.`;
  return AWAY_DAYS.includes(idleDays) ? 'Your garden is here when you are.' : null;
}
