import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, buildStudyWeeks, formatStudyDuration, mondayOf } from '../lib/study-weeks.ts';

test('mondayOf aligns any day of the week to Monday and addDays steps cleanly', () => {
  // 2026-12-16 is a Wednesday
  assert.equal(mondayOf('2026-12-16'), '2026-12-14');
  // 2026-12-20 is a Sunday -> Monday is 2026-12-14
  assert.equal(mondayOf('2026-12-20'), '2026-12-14');
  // 2026-12-14 is a Monday
  assert.equal(mondayOf('2026-12-14'), '2026-12-14');
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
});

test('formatStudyDuration formats 0, sub-minute, minutes, and hours cleanly', () => {
  assert.equal(formatStudyDuration(0), '0 min');
  assert.equal(formatStudyDuration(25_000), '< 1 min');
  assert.equal(formatStudyDuration(14 * 60_000), '14 min');
  assert.equal(formatStudyDuration(60 * 60_000), '1h');
  assert.equal(formatStudyDuration(85 * 60_000), '1h 25m');
});

test('buildStudyWeeks aggregates Mon–Sun totals, active days, and week labels', () => {
  const weeks = buildStudyWeeks([
    { day: '2026-12-14', ms: 600_000 }, // Mon this week (10 min)
    { day: '2026-12-16', ms: 900_000 }, // Wed this week (15 min)
    { day: '2026-12-09', ms: 1_200_000 }, // Wed last week (20 min)
    { day: '2026-11-30', ms: 300_000 }, // Mon two weeks ago (5 min)
  ], '2026-12-16', 4);

  assert.equal(weeks.length, 4);
  const current = weeks[3];
  const last = weeks[2];
  const earlier = weeks[1];

  assert.equal(current.label, 'This week');
  assert.equal(current.start, '2026-12-14');
  assert.equal(current.end, '2026-12-20');
  assert.equal(current.totalMs, 1_500_000);
  assert.equal(current.activeDays, 2);
  assert.equal(current.days[2].isToday, true);
  assert.equal(current.days[4].isFuture, true);

  assert.equal(last.label, 'Last week');
  assert.equal(last.totalMs, 1_200_000);
  assert.equal(last.activeDays, 1);

  assert.equal(earlier.label, 'Nov 30 – Dec 6');
  assert.equal(earlier.totalMs, 300_000);
  assert.equal(earlier.activeDays, 1);
});
