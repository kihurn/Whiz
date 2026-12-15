'use client';

import Link from 'next/link';
import { useEffect, useState, useTransition } from 'react';
import { setReminderSlotAction, subscribeAction, unsubscribeAction } from '@/app/(app)/settings/actions';

type Slot = 'morning' | 'afternoon' | 'evening';
type State = 'loading' | 'unconfigured' | 'install' | 'unsupported' | 'off' | 'on' | 'blocked';

const SLOTS: { slot: Slot; name: string; time: string }[] = [
  { slot: 'morning', name: 'Morning', time: '8 am' },
  { slot: 'afternoon', name: 'Afternoon', time: '1 pm' },
  { slot: 'evening', name: 'Evening', time: '7 pm' },
];

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const bin = atob(base64url.replaceAll('-', '+').replaceAll('_', '/').padEnd(Math.ceil(base64url.length / 4) * 4, '='));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}

// vapidKey is the public key, passed from a server component; null when reminders are not set up.
export function ReminderCard({ vapidKey, slot: initialSlot }: { vapidKey: string | null; slot: Slot }) {
  const [state, setState] = useState<State>(vapidKey ? 'loading' : 'unconfigured');
  const [slot, setSlot] = useState<Slot>(initialSlot);
  const [pending, start] = useTransition();
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!vapidKey) return;
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
    const standalone = matchMedia('(display-mode: standalone)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (ios && !standalone) { setState('install'); return; } // eslint-disable-line react-hooks/set-state-in-effect -- browser-only state, read after mount
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { setState('unsupported'); return; }
    if (Notification.permission === 'denied') { setState('blocked'); return; }
    navigator.serviceWorker.getRegistration('/sw.js')
      .then(reg => reg?.pushManager.getSubscription())
      .then(sub => setState(sub && Notification.permission === 'granted' ? 'on' : 'off'))
      .catch(() => setState('off'));
  }, [vapidKey]);

  // The permission prompt must come from this tap, so it is the first thing awaited.
  async function turnOn() {
    setNote('');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') { setState(permission === 'denied' ? 'blocked' : 'off'); return; }
      await navigator.serviceWorker.register('/sw.js');
      const reg = await navigator.serviceWorker.ready;
      const sub = reg.pushManager.getSubscription().then(s => s ?? reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(vapidKey!),
      }));
      const made = await sub;
      if (await subscribeAction(made.toJSON())) { setState('on'); return; }
      await made.unsubscribe();
    } catch {}
    setNote('Reminders could not be turned on here. You can try again later.');
    setState('off');
  }

  async function turnOff() {
    setNote('');
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await unsubscribeAction(sub.endpoint); // if this throws the server still has it, so stay on
        await sub.unsubscribe().catch(() => {});
      }
    } catch {
      setNote('Reminders could not be turned off just now. Please try again in a moment.');
      return;
    }
    setState('off');
  }

  const usable = state === 'on' || state === 'off';
  return (
    <section className="card flex flex-col gap-2 px-4 py-3" aria-labelledby="reminder-title">
      <b id="reminder-title">Daily reminder</b>
      {state === 'unconfigured' && <p className="sub">Reminders are not set up yet.</p>}
      {state === 'install' && (
        <p className="sub">Add Whiz to your Home Screen first, then reminders can be turned on. <Link href="/install" className="underline">How to add it</Link></p>
      )}
      {state === 'unsupported' && <p className="sub">This browser cannot show reminders.</p>}
      {state === 'blocked' && <p className="sub">Notifications are switched off for Whiz in your browser settings. You can turn them on there.</p>}
      {(state === 'unconfigured' || usable || state === 'loading') && (
        <button
          type="button"
          className={state === 'on' ? 'btn' : 'btn primary'}
          disabled={!usable || pending}
          aria-pressed={state === 'on'}
          onClick={() => start(state === 'on' ? turnOff : turnOn)}
        >
          {state === 'on' ? 'Reminders on' : 'Turn on reminders'}
        </button>
      )}
      {note && <p className="sub" role="status">{note}</p>}
      <fieldset className="flex flex-col gap-1" disabled={state === 'unconfigured'}>
        <legend className="sub">Time</legend>
        {SLOTS.map(s => (
          <label key={s.slot} className="flex min-h-11 items-center gap-3">
            <input
              type="radio"
              name="reminderSlot"
              value={s.slot}
              checked={slot === s.slot}
              className="size-5"
              onChange={() => {
                const before = slot;
                setSlot(s.slot);
                start(async () => { if (!(await setReminderSlotAction(s.slot))) setSlot(before); });
              }}
            />
            <span>{s.name}</span><span className="sub ml-auto">{s.time}</span>
          </label>
        ))}
        <small className="sub">It can arrive up to an hour later.</small>
      </fieldset>
    </section>
  );
}
