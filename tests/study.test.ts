import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayId, sameHost } from '../lib/study.ts';

const round = '3f2b8c1a-9d4e-4f60-a1b2-c3d4e5f60718';

test('a round has one study id per day, still a uuid', () => {
  assert.equal(dayId(round, '2026-12-15'), dayId(round, '2026-12-15'));
  assert.notEqual(dayId(round, '2026-12-15'), dayId(round, '2026-12-16'));
  assert.equal(dayId(round, '2026-12-15'), '3f2b8c1a-9d4e-4f60-a1b2-c3d420261215');
});

test('only an Origin on this host is accepted', () => {
  assert.equal(sameHost('https://whiz.example', 'whiz.example'), true);
  assert.equal(sameHost('http://localhost:3000', 'localhost:3000'), true);
  assert.equal(sameHost('https://ais-dev.run.app', '127.0.0.1:3000', 'ais-dev.run.app'), true);
  assert.equal(sameHost('https://evil.example', '127.0.0.1:3000', 'ais-dev.run.app'), false);
  assert.equal(sameHost('https://evil.example', 'whiz.example'), false);
  assert.equal(sameHost('null', 'whiz.example'), false);
  assert.equal(sameHost(null, 'whiz.example'), false);
  assert.equal(sameHost('https://whiz.example', null), false);
});
