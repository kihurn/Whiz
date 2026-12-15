import assert from 'node:assert/strict';
import test from 'node:test';
import { stageStatus, statusAround } from '../lib/progress.ts';

const tz = 'Australia/Sydney';
const d = (s: string) => new Date(s);
const status = (clears: string[], now: string) => stageStatus(clears.map(d), d(now), tz);

// 23:00 on 1 March in Sydney is the last clear.
const mastered = ['2026-02-27T01:00:00Z', '2026-02-28T01:00:00Z', '2026-03-01T12:00:00Z'];

test('counts clears up to mastered', () => {
  assert.equal(status([], '2026-03-02T00:00:00Z'), 'not-started');
  assert.equal(status(mastered.slice(0, 1), '2026-03-02T00:00:00Z'), 'learning');
  assert.equal(status(mastered.slice(0, 2), '2026-03-02T00:00:00Z'), 'getting-there');
  assert.equal(status(mastered, '2026-03-02T00:00:00Z'), 'mastered');
});

test('needs two different local days to master', () => {
  // Same Sydney day, two UTC days.
  assert.equal(status(['2026-03-01T20:00:00Z', '2026-03-01T23:30:00Z', '2026-03-02T01:00:00Z'], '2026-03-02T02:00:00Z'), 'getting-there');
});

test('asks for a refresh after 21 calendar days', () => {
  assert.equal(status(mastered, '2026-03-21T12:00:00Z'), 'mastered'); // 20 days
  assert.equal(status(mastered, '2026-03-21T14:00:00Z'), 'refresh'); // 21 days, under 21 x 24h
  assert.equal(status([...mastered].reverse(), '2026-03-21T14:00:00Z'), 'refresh');
  assert.equal(status([...mastered, '2026-03-21T13:30:00Z'], '2026-03-21T14:00:00Z'), 'mastered');
});

test('counts days across a daylight saving change', () => {
  // Sydney leaves daylight saving on 5 April 2026.
  const clears = ['2026-03-18T01:00:00Z', '2026-03-19T01:00:00Z', '2026-03-20T01:00:00Z'];
  assert.equal(status(clears, '2026-04-09T13:30:00Z'), 'mastered'); // 23:30 on 9 April, 20 days
  assert.equal(status(clears, '2026-04-09T14:30:00Z'), 'refresh'); // 00:30 on 10 April, 21 days
});

test('masters three clears across exactly two days', () => {
  assert.equal(status(['2026-03-01T01:00:00Z', '2026-03-01T02:00:00Z', '2026-03-02T01:00:00Z'], '2026-03-02T02:00:00Z'), 'mastered');
});

test('the status around one clear ignores that clear and any later one', () => {
  const clears = ['2026-01-01T10:00:00Z', '2026-01-02T10:00:00Z', '2026-01-03T10:00:00Z', '2026-02-01T10:00:00Z'].map(d => new Date(d));
  // A retried save finds its own clear already stored, and must still read as the one that mastered.
  assert.deepEqual(statusAround(clears, clears[2], 'UTC'), { before: 'getting-there', status: 'mastered', clears: 3 });
  assert.deepEqual(statusAround(clears, clears[3], 'UTC'), { before: 'refresh', status: 'mastered', clears: 4 });
  // A round that was not cleared added nothing.
  assert.deepEqual(statusAround(clears.slice(0, 1), clears[1], 'UTC'), { before: 'learning', status: 'learning', clears: 1 });
});
