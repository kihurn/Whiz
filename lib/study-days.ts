import { daysBetween } from './goal.ts';

// Study days for the profile. Never a streak: a missed day only changes the wording, never the count.
// days: local calendar days (YYYY-MM-DD) with any study; today: the learner's local today.
export function studyDays(days: string[], today: string) {
  const set = new Set(days);
  const week = [...set].filter(d => daysBetween(d, today) >= 0 && daysBetween(d, today) < 7).length;
  const yesterday = new Date(Date.parse(today) - 86_400_000).toISOString().slice(0, 10);
  return {
    week,
    ever: set.size > 0,
    // Nothing today and nothing yesterday, after having studied before.
    gap: set.size > 0 && !set.has(today) && !set.has(yesterday),
  };
}
