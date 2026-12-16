import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chat, CoreError, generatorEnabled, mayGenerate, parseRetryAfter, validate, MODEL, type CoreConfig, type Schema } from '../lib/core-client.ts';

const schema: Schema = {
  type: 'object', required: ['title', 'n'],
  properties: { title: { type: 'string', minLength: 1 }, n: { type: 'integer', minimum: 0 }, tags: { type: 'array', items: { type: 'string' } } },
};
const req = { messages: [{ role: 'user' as const, content: 'hi' }], schema };
const KEY = 'test-key-123';

async function fake(handler: (req: IncomingMessage, res: ServerResponse, body: string) => void) {
  const server = createServer((rq, rs) => {
    let body = '';
    rq.on('data', d => (body += d));
    rq.on('end', () => handler(rq, rs, body));
  });
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const config: CoreConfig = { url, key: KEY, timeoutMs: 2000, enabled: true };
  return { config, close: () => { server.closeAllConnections(); server.close(); } };
}
const reply = (res: ServerResponse, content: unknown) => {
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ message: { role: 'assistant', content: typeof content === 'string' ? content : JSON.stringify(content) } }));
};
const err = (p: Promise<unknown>) => p.then(() => { throw new Error('expected an error'); }, (e: unknown) => e as CoreError);
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: unknown) => (e as CoreError).code);

test('success: sends the documented request and returns validated JSON', async () => {
  let seen: { auth?: string; url?: string; body?: Record<string, unknown> } = {};
  const s = await fake((rq, rs, body) => { seen = { auth: rq.headers.authorization, url: rq.url, body: JSON.parse(body) }; reply(rs, { title: 'a', n: 2 }); });
  assert.deepEqual(await chat(req, s.config), { title: 'a', n: 2 });
  assert.equal(seen.url, '/api/chat');
  assert.equal(seen.auth, `Bearer ${KEY}`);
  assert.equal(seen.body?.model, MODEL);
  assert.equal(seen.body?.stream, false);
  assert.equal(seen.body?.think, false);
  assert.deepEqual(seen.body?.format, schema);
  assert.ok((seen.body?.options as { num_predict: number }).num_predict < 8192);
  s.close();
});

test('bad output: not JSON, or not the schema', async () => {
  let n = 0;
  const s = await fake((_q, rs) => { n++; reply(rs, n === 1 ? 'not json {' : { title: '', n: 1 }); });
  assert.equal(await code(chat(req, s.config)), 'bad_output');
  assert.equal(await code(chat(req, s.config)), 'bad_output');
  s.close();
});

test('429 with Retry-After seconds, and as a date', async () => {
  let n = 0;
  const s = await fake((_q, rs) => { rs.statusCode = 429; rs.setHeader('retry-after', n++ ? new Date(Date.now() + 90_000).toUTCString() : '30'); rs.end('slow down'); });
  const a = await err(chat(req, s.config));
  assert.equal(a.code, 'rate_limited');
  assert.equal(a.retryAfterMs, 30_000);
  const b = await err(chat(req, s.config));
  assert.ok(b.retryAfterMs! > 80_000 && b.retryAfterMs! <= 90_000);
  s.close();
});

test('status mapping: 401, 403 with invalid key, 503 bodies', async () => {
  const cases: [number, string, string][] = [
    [401, '', 'approval_needed'], [403, 'pending approval', 'approval_needed'], [401, 'invalid key', 'auth'],
    [503, 'engine offline', 'engine_offline'], [503, 'GPU busy', 'gpu_busy'], [502, 'queue is full', 'queue_busy'], [400, 'x', 'bad_output'],
  ];
  for (const [status, text, want] of cases) {
    const s = await fake((_q, rs) => { rs.statusCode = status; rs.end(text); });
    assert.equal(await code(chat(req, s.config)), want, `${status} ${text}`);
    s.close();
  }
});

test('errors never carry the key or the URL', async () => {
  const s = await fake((_q, rs) => { rs.statusCode = 503; rs.end(`down at ${KEY}`); });
  const e = await err(chat(req, s.config));
  assert.ok(!e.message.includes(KEY) && !e.message.includes(s.config.url) && !String(e.stack).includes(KEY));
  s.close();
});

test('offline: nothing listening is unreachable', async () => {
  const s = await fake(() => {});
  s.close();
  assert.equal(await code(chat(req, s.config)), 'unreachable');
});

test('timeout is unreachable', async () => {
  const s = await fake(() => { /* never answers */ });
  assert.equal(await code(chat(req, { ...s.config, timeoutMs: 150 })), 'unreachable');
  s.close();
});

test('two calls never overlap', async () => {
  let active = 0, peak = 0, calls = 0;
  const s = await fake((_q, rs) => {
    calls++; active++; peak = Math.max(peak, active);
    setTimeout(() => { active--; reply(rs, { title: 'a', n: 1 }); }, 60);
  });
  await Promise.all([chat(req, s.config), chat(req, s.config), chat(req, s.config)]);
  assert.equal(calls, 3);
  assert.equal(peak, 1);
  s.close();
});

test('a failed call does not block the queue', async () => {
  const s = await fake((_q, rs) => reply(rs, { title: 'a', n: 1 }));
  const bad = chat(req, { ...s.config, key: '', }).catch(() => 'failed');
  assert.equal(await bad, 'failed');
  assert.deepEqual(await chat(req, s.config), { title: 'a', n: 1 });
  s.close();
});

test('disabled flag: exactly "1" runs', async () => {
  assert.equal(await code(chat(req, { url: 'http://x', key: 'k', timeoutMs: 100, enabled: false })), 'disabled');
  assert.equal(generatorEnabled({ GENERATOR_ENABLED: '1' }), true);
  for (const v of [undefined, '', '0', 'true', ' 1', '11']) assert.equal(generatorEnabled({ GENERATOR_ENABLED: v }), false);
});

test('only an owner may generate, and only while enabled', () => {
  const env = { GENERATOR_ENABLED: '1', GENERATOR_EMAILS: 'o@x.com', SEED_OWNER_EMAIL: undefined };
  assert.equal(mayGenerate('O@x.com', env), true);
  assert.equal(mayGenerate('learner@x.com', env), false);
  assert.equal(mayGenerate('o@x.com', { ...env, GENERATOR_ENABLED: undefined }), false);
});

test('parseRetryAfter and validate basics', () => {
  assert.equal(parseRetryAfter('5'), 5000);
  assert.equal(parseRetryAfter('soon'), null);
  assert.equal(parseRetryAfter(null), null);
  assert.equal(validate({ title: 'x', n: 1.5 }, schema), false);
  assert.equal(validate({ title: 'x', n: 1, tags: ['a', 2] }, schema), false);
  assert.equal(validate({ title: 'x', n: 1, tags: ['a'] }, schema), true);
  assert.equal(validate([], schema), false);
});
