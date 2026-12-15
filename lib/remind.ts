// What to push to one learner now, and which push endpoints we accept (docs/design.md, "Daily goal").
import { daysBetween, reminder } from './goal.ts';

// lastStudyDay and joinedDay are local days (YYYY-MM-DD). joinedDay counts only until the first study day.
export function reminderText(u: {
  goalMinutes: number;
  todayMs: number;
  lastStudyDay: string | null;
  joinedDay: string;
  today: string;
}): string | null {
  const idleDays = Math.max(0, daysBetween(u.lastStudyDay ?? u.joinedDay, u.today));
  return reminder(u.goalMinutes, u.todayMs, idleDays);
}

// The server posts to these URLs, so only real push services qualify.
const PUSH_HOSTS = [
  /(^|\.)push\.apple\.com$/,
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /\.notify\.windows\.com$/,
];

export function isPushEndpoint(value: unknown): boolean {
  if (typeof value !== 'string' || value.length > 2048) return false;
  let url: URL;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return false;
  return PUSH_HOSTS.some(p => p.test(url.hostname));
}
