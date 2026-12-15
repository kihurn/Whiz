import assert from 'node:assert/strict';
import test from 'node:test';
import { STALE_MS, activeKey, createOutbox, staleGame } from '../lib/quiz-outbox.ts';

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    key: (index: number) => [...data.keys()][index] ?? null,
    get length() { return data.size; },
  };
}

const finished = (sessionId: string, chapterId = 'c') => ({ sessionId, chapterId });
test('a settled finished game goes stale after ten minutes, a reload within them keeps it', () => {
  const finishedAt = 1_000_000;
  assert.equal(staleGame({ saved: 'ok', finishedAt }, finishedAt + STALE_MS - 1), false);
  assert.equal(staleGame({ saved: 'ok', finishedAt }, finishedAt + STALE_MS + 1), true);
  assert.equal(staleGame({ saved: null, finishedAt }, finishedAt + STALE_MS + 1), true); // refused is settled too
  // Not settled yet: it is the only copy of what she was shown.
  assert.equal(staleGame({ finishedAt }, finishedAt + 10 * STALE_MS), false);
  // Mid-round games never go stale.
  assert.equal(staleGame({}, 10 * STALE_MS), false);
  // Settled with no time on it (older record): stale.
  assert.equal(staleGame({ saved: 'ok' }, 5), true);
});

test('a corrupt waiting entry is removed instead of blocking the outbox', async () => {
  const store = memory();
  store.setItem('quiz-save:u:s1', '{not json');
  const outbox = createOutbox(() => store, async () => 'ok');
  await outbox.sync('u');
  assert.equal(store.data.size, 0);
});

const game = (sessionId: string) => ({ round: { sessionId }, questions: ['kept'] });
type Game = ReturnType<typeof game> & { saved?: string | null };

test('a saved round leaves the outbox and marks its stored game', async () => {
  const store = memory();
  const outbox = createOutbox(() => store, async () => 'ok');
  outbox.keep(activeKey('u', 'c'), game('s1'));
  outbox.put('u', finished('s1'));
  await outbox.sync('u');
  assert.deepEqual([...store.data.keys()], [activeKey('u', 'c')]);
  assert.deepEqual(outbox.read<Game>(activeKey('u', 'c')), { ...game('s1'), saved: 'ok' });
  assert.deepEqual(outbox.result('s1'), { saved: 'ok' });
});

test('a failed send keeps everything and is retried', async () => {
  const store = memory();
  let online = false;
  const outbox = createOutbox(() => store, async () => {
    if (!online) throw new Error('offline');
    return 'ok';
  });
  outbox.keep(activeKey('u', 'c'), game('s1'));
  outbox.put('u', finished('s1'));
  await outbox.sync('u');
  assert.equal(store.data.size, 2);
  assert.deepEqual(outbox.result('s1'), {});
  online = true;
  await outbox.sync('u');
  assert.equal(store.data.size, 1);
  assert.deepEqual(outbox.result('s1'), { saved: 'ok' });
});

test('a rejected round is settled with null, and a newer game is left alone', async () => {
  const store = memory();
  const outbox = createOutbox(() => store, async () => null);
  outbox.keep(activeKey('u', 'c'), game('newer'));
  outbox.put('u', finished('s1'));
  await outbox.sync('u');
  assert.deepEqual(outbox.result('s1'), { saved: null });
  assert.deepEqual(outbox.read<Game>(activeKey('u', 'c')), game('newer'));
});

test('one request per round, only for the signed-in user', async () => {
  const store = memory();
  const sent: string[] = [];
  let release = () => {};
  const gate = new Promise<void>(resolve => { release = resolve; });
  const outbox = createOutbox(() => store, async (round: ReturnType<typeof finished>) => {
    sent.push(round.sessionId);
    await gate;
    return 'ok';
  });
  outbox.put('u', finished('s1'));
  outbox.put('other', finished('s2'));
  const both = Promise.all([outbox.sync('u'), outbox.sync('u')]);
  release();
  await both;
  assert.deepEqual(sent, ['s1']);
  assert.equal(store.data.size, 1);
});

test('a round still saves when storage is blocked', async () => {
  const sent: unknown[] = [];
  const outbox = createOutbox(() => { throw new Error('blocked'); }, async (round: ReturnType<typeof finished>) => {
    sent.push(round);
    return 'ok';
  });
  outbox.put('u', finished('s1'));
  await outbox.sync('u');
  assert.deepEqual(sent, [finished('s1')]);
});

test('listeners hear each result until they leave', async () => {
  const store = memory();
  const outbox = createOutbox(() => store, async () => 'ok');
  let calls = 0;
  const leave = outbox.subscribe(() => calls++);
  outbox.put('u', finished('s1'));
  await outbox.sync('u');
  leave();
  outbox.put('u', finished('s2'));
  await outbox.sync('u');
  assert.equal(calls, 1);
});
