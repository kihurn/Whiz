// Client for the local model server (C0RE). Server only: the key and URL never reach the browser.
// Pure of Next.js so it runs under node --test; it reads process.env only when no config is passed.
import { isOwnerEmail } from './owner.ts';

export const MODEL = 'gemma4-12b-qat-bf16-mtp:latest';
export const TIMEOUT_MS = 240_000;
const MAX_TOKENS = 8000; // the server's limit is 8,192 per request

export type CoreErrorCode =
  | 'approval_needed' | 'gpu_busy' | 'queue_busy' | 'rate_limited' | 'engine_offline'
  | 'unreachable' | 'bad_output' | 'auth' | 'disabled';

// Safe to show in the browser: no key, no URL, no server text.
const MESSAGES: Record<CoreErrorCode, string> = {
  approval_needed: 'The model server has not approved this app yet.',
  gpu_busy: 'The model server is busy with another job.',
  queue_busy: 'The model server queue is full.',
  rate_limited: 'The model server asked us to slow down.',
  engine_offline: 'The model is offline. The PC may be off.',
  unreachable: 'Could not reach the model server.',
  bad_output: 'The model returned something we could not use.',
  auth: 'The model server refused the key.',
  disabled: 'The generator is turned off.',
};

export class CoreError extends Error {
  code: CoreErrorCode;
  retryAfterMs: number | null;
  constructor(code: CoreErrorCode, retryAfterMs: number | null = null) {
    super(MESSAGES[code]);
    this.code = code;
    this.retryAfterMs = retryAfterMs;
  }
}

// The flag must be exactly "1": unset, empty or "true" all mean off.
export function generatorEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.GENERATOR_ENABLED === '1';
}

// Only an owner may start or resume a job, and only while the generator is on.
export function mayGenerate(email: string, env: Record<string, string | undefined> = process.env): boolean {
  return generatorEnabled(env) && isOwnerEmail(email, env.GENERATOR_EMAILS, env.SEED_OWNER_EMAIL);
}

// Retry-After is seconds or an HTTP date. Null when missing or unreadable.
export function parseRetryAfter(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const v = value.trim();
  const ms = /^\d+(\.\d+)?$/.test(v) ? Number(v) * 1000 : Date.parse(v) - now;
  return Number.isFinite(ms) ? Math.max(0, Math.min(ms, 24 * 3600_000)) : null;
}

export function errorForStatus(status: number, body: string, retryAfter: string | null): CoreError {
  const text = body.toLowerCase();
  if (status === 401 || status === 403) {
    const refused = /invalid|revoked|expired|wrong|bad key/.test(text) && !/approv|pending/.test(text);
    return new CoreError(refused ? 'auth' : 'approval_needed');
  }
  if (status === 429) return new CoreError('rate_limited', parseRetryAfter(retryAfter));
  if (status === 502 || status === 503 || status === 504 || status === 500) {
    if (/gpu/.test(text)) return new CoreError('gpu_busy', parseRetryAfter(retryAfter));
    if (/queue|busy|capacity/.test(text)) return new CoreError('queue_busy', parseRetryAfter(retryAfter));
    return new CoreError('engine_offline', parseRetryAfter(retryAfter));
  }
  return new CoreError('bad_output');
}

// A JSON schema subset: type, properties, required, items, enum, minItems/maxItems, minLength/maxLength, minimum/maximum.
export type Schema = {
  type?: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean';
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  enum?: unknown[];
  minItems?: number;
  maxItems?: number;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
};

export function validate(value: unknown, schema: Schema): boolean {
  if (schema.enum && !schema.enum.includes(value)) return false;
  switch (schema.type) {
    case 'string':
      return typeof value === 'string' && value.length >= (schema.minLength ?? 0) && value.length <= (schema.maxLength ?? Infinity);
    case 'number': case 'integer':
      return typeof value === 'number' && Number.isFinite(value) && (schema.type === 'number' || Number.isInteger(value))
        && value >= (schema.minimum ?? -Infinity) && value <= (schema.maximum ?? Infinity);
    case 'boolean':
      return typeof value === 'boolean';
    case 'array':
      return Array.isArray(value) && value.length >= (schema.minItems ?? 0) && value.length <= (schema.maxItems ?? Infinity)
        && (!schema.items || value.every(v => validate(v, schema.items!)));
    case 'object': {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
      const o = value as Record<string, unknown>;
      return (schema.required ?? []).every(k => k in o)
        && Object.entries(schema.properties ?? {}).every(([k, s]) => !(k in o) || validate(o[k], s));
    }
    default:
      return true;
  }
}

export type CoreConfig = { url: string; key: string; timeoutMs: number; enabled: boolean };

function envConfig(): CoreConfig {
  let url = process.env.C0RE_URL ?? '';
  while (url.endsWith('/')) url = url.slice(0, -1);
  return {
    url,
    key: process.env.C0RE_API_KEY ?? '',
    timeoutMs: TIMEOUT_MS,
    enabled: generatorEnabled(),
  };
}

export type ChatRequest = {
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
  schema: Schema;
  temperature?: number;
  maxTokens?: number;
};

// One request at a time: calls queue on this chain, so two never overlap even under concurrent routes.
// shortcut: one server process only; a second serverless instance can still overlap, the lease keeps batches apart.
let tail: Promise<unknown> = Promise.resolve();

export function chat<T>(req: ChatRequest, config: CoreConfig = envConfig()): Promise<T> {
  const run = tail.then(() => call<T>(req, config));
  tail = run.catch(() => undefined);
  return run;
}

async function call<T>(req: ChatRequest, c: CoreConfig): Promise<T> {
  if (!c.enabled) throw new CoreError('disabled');
  if (!c.url || !c.key) throw new CoreError('unreachable');
  let res: Response;
  try {
    res = await fetch(`${c.url}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${c.key}` },
      body: JSON.stringify({
        model: MODEL,
        messages: req.messages,
        stream: false,
        think: false,
        format: req.schema,
        options: { temperature: req.temperature ?? 0.2, num_predict: Math.min(req.maxTokens ?? MAX_TOKENS, MAX_TOKENS) },
      }),
      signal: AbortSignal.timeout(c.timeoutMs),
    });
  } catch {
    throw new CoreError('unreachable'); // network failure or timeout; the message never carries the URL
  }
  if (!res.ok) throw errorForStatus(res.status, await res.text().catch(() => ''), res.headers.get('retry-after'));
  try {
    const body = (await res.json()) as { message?: { content?: unknown } };
    const content = body.message?.content;
    const parsed: unknown = typeof content === 'string' ? JSON.parse(content) : content;
    if (!validate(parsed, req.schema)) throw new Error('schema');
    return parsed as T;
  } catch {
    throw new CoreError('bad_output');
  }
}
