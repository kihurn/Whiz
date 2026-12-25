import { sendNotification } from 'web-push';
import { dropSubscription } from './db';

export type PushRow = { endpoint: string; p256dh: string; auth: string };

export function vapidDetails() {
  // Trimmed: a line break pasted along with a value makes every send fail, while signing up still works.
  const [publicKey, privateKey, subject] = [process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY, process.env.VAPID_SUBJECT].map(v => v?.trim());
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

// One push to one device. An endpoint the push service has retired is deleted.
export async function sendPush(sub: PushRow, body: string, details: NonNullable<ReturnType<typeof vapidDetails>>): Promise<'sent' | 'gone' | 'failed'> {
  try {
    await sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify({ title: 'Whiz', body, url: '/' }),
      // High: a sleeping phone holds normal pushes, and one held past its TTL is thrown away.
      { TTL: 4 * 3600, urgency: 'high', timeout: 8000, vapidDetails: details },
    );
    return 'sent';
  } catch (error) {
    const { statusCode, body: reason, message } = error as { statusCode?: number; body?: string; message?: string };
    if (statusCode === 404 || statusCode === 410) {
      await dropSubscription(sub.endpoint);
      return 'gone';
    }
    // The service and its reason only: the endpoint and the subject address stay out of the logs.
    console.error('push failed', new URL(sub.endpoint).hostname, statusCode ?? message?.split('.')[0], reason?.slice(0, 200));
    return 'failed';
  }
}
