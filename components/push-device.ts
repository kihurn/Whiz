import { isSubscribedAction, subscribeAction, unsubscribeAction } from '@/app/(app)/settings/actions';

// This browser's push subscription. The learner's choice is remembered per user, so a subscription the browser
// or the push service dropped can be made again without asking.
const wantKey = (userId: string) => `whiz-reminders:${userId}`;

function wanted(userId: string): boolean | null {
  try {
    const value = localStorage.getItem(wantKey(userId));
    return value === null ? null : value === 'on';
  } catch { return null; }
}

function remember(userId: string, on: boolean) {
  try { localStorage.setItem(wantKey(userId), on ? 'on' : 'off'); } catch {}
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const bin = atob(base64url.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(base64url.length / 4) * 4, '='));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}

// A subscription made for an older server key is refused by every push service.
function sameKey(sub: PushSubscription, vapidKey: string): boolean {
  const key = sub.options.applicationServerKey;
  if (!key) return true; // this browser does not say
  const [made, wanted] = [new Uint8Array(key), keyBytes(vapidKey)];
  return made.length === wanted.length && made.every((byte, i) => byte === wanted[i]);
}

// One at a time: two at once could each drop what the other just made.
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const next = last.then(job, job);
  last = next.catch(() => {});
  return next;
}

async function drop(sub: PushSubscription) {
  await unsubscribeAction(sub.endpoint);
  await sub.unsubscribe();
}

// Keeps a subscription the server still has. Anything else is replaced: the server deletes the ones the
// push service has retired, and storing such a one again would only look like "On".
async function ensure(vapidKey: string): Promise<boolean> {
  if (!await navigator.serviceWorker.getRegistration('/sw.js')) return false;
  const { pushManager } = await navigator.serviceWorker.ready;
  const old = await pushManager.getSubscription();
  if (old && sameKey(old, vapidKey) && await isSubscribedAction(old.endpoint)) return true;
  if (old) await drop(old);
  const made = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey) });
  if (await subscribeAction(made.toJSON())) return true;
  await made.unsubscribe();
  return false;
}

// Repairs this device if this user turned reminders on here. True when they are on. Throws when offline.
export const syncDevice = (userId: string, vapidKey: string) => inTurn(async () => {
  if (Notification.permission !== 'granted') return false;
  let want = wanted(userId);
  if (want === null) { // turned on before the choice was remembered
    const sub = await (await navigator.serviceWorker.getRegistration('/sw.js'))?.pushManager.getSubscription();
    want = Boolean(sub && await isSubscribedAction(sub.endpoint));
    if (want) remember(userId, true);
  }
  return want && ensure(vapidKey);
});

export const turnOnDevice = (userId: string, vapidKey: string) => inTurn(async () => {
  await navigator.serviceWorker.register('/sw.js');
  const on = await ensure(vapidKey);
  if (on) remember(userId, true);
  return on;
});

// Throws while the server still has the device. userId null keeps the choice, for signing out.
export const dropDevice = (userId: string | null) => inTurn(async () => {
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration('/sw.js') : undefined;
  const sub = await reg?.pushManager?.getSubscription();
  if (sub) await unsubscribeAction(sub.endpoint);
  if (userId) remember(userId, false);
  await sub?.unsubscribe().catch(() => {});
});
