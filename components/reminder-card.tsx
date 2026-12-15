'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Switch } from '@/components/switch';
import { useToast } from '@/components/toast';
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

// What this browser can do, read fresh each time. Null: nothing to show yet.
async function detect(vapidKey: string | null): Promise<State> {
  if (!vapidKey) return 'unconfigured';
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return 'install'; // iOS allows push only for an app on the Home Screen
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    const sub = await reg?.pushManager.getSubscription();
    return sub && Notification.permission === 'granted' ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

// vapidKey is the public key, passed from a server component; null when reminders are not set up.
export function ReminderCard({ vapidKey, slot: initialSlot }: { vapidKey: string | null; slot: Slot }) {
  const [state, setState] = useState<State>(vapidKey ? 'loading' : 'unconfigured');
  const [slot, setSlot] = useState<Slot>(initialSlot);
  // The switch moves at the tap and stays there while the browser and the server answer.
  const [busy, setBusy] = useState<'on' | 'off' | null>(null);
  const busyNow = useRef(busy);
  const [note, setNote] = useState('');
  const { show, toast } = useToast();

  // Read on arrival and whenever she comes back to the app, since the permission may have changed in her phone settings.
  useEffect(() => {
    let live = true;
    const read = () => void detect(vapidKey).then(next => { if (live && !busyNow.current) setState(next); });
    read();
    const visible = () => document.visibilityState === 'visible' && read();
    document.addEventListener('visibilitychange', visible);
    return () => { live = false; document.removeEventListener('visibilitychange', visible); };
  }, [vapidKey]);

  // The permission prompt must come from this tap, so it is the first thing awaited.
  async function turnOn(): Promise<State> {
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'denied') return 'blocked';
      if (permission !== 'granted') { setNote('Allow notifications when your browser asks, then try again.'); return 'off'; }
      await navigator.serviceWorker.register('/sw.js');
      const reg = await navigator.serviceWorker.ready;
      const made = await (reg.pushManager.getSubscription().then(s => s ?? reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(vapidKey!),
      })));
      if (await subscribeAction(made.toJSON())) return 'on';
      await made.unsubscribe();
    } catch {}
    setNote('Reminders could not be turned on here. You can try again later.');
    return 'off';
  }

  async function turnOff(): Promise<State> {
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js');
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        await unsubscribeAction(sub.endpoint); // if this throws the server still has it, so stay on
        await sub.unsubscribe().catch(() => {});
      }
      return 'off';
    } catch {
      setNote('Reminders could not be turned off just now. Please try again in a moment.');
      return 'on';
    }
  }

  async function toggle(on: boolean) {
    if (busyNow.current) return;
    busyNow.current = on ? 'on' : 'off';
    setBusy(busyNow.current);
    setNote('');
    const next = await (on ? turnOn() : turnOff());
    busyNow.current = null;
    setBusy(null);
    setState(next);
  }

  function pick(next: Slot) {
    const before = slot;
    setSlot(next);
    void setReminderSlotAction(next).catch(() => false).then(ok => {
      if (ok) show('Saved');
      else { setSlot(before); show('Could not save. Please try again.'); }
    });
  }

  const shown = busy ? busy === 'on' : state === 'on';
  const usable = state === 'on' || state === 'off';
  return (
    <section className="card flex flex-col gap-3 px-4 py-3" aria-labelledby="reminder-title">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1"><b id="reminder-title">Daily reminder</b><br /><small className="sub">A nudge to study once a day.</small></div>
        <span className="text-sm font-extrabold" aria-hidden="true">{shown ? 'On' : 'Off'}</span>
        <Switch label="Daily reminder" checked={shown} disabled={!usable || busy !== null} onChange={toggle} />
      </div>
      {state === 'unconfigured' && <p className="sub text-sm">Reminders are not set up yet.</p>}
      {state === 'install' && (
        <p className="sub text-sm">iPhone and iPad only allow reminders once Whiz is on your Home Screen. <Link href="/install" className="underline">How to add it</Link></p>
      )}
      {state === 'unsupported' && (
        <p className="sub text-sm">This browser cannot show reminders. On iPhone and iPad, add Whiz to your Home Screen first. <Link href="/install" className="underline">How to add it</Link></p>
      )}
      {state === 'blocked' && <p className="sub text-sm">Notifications are blocked for Whiz. Allow them in your browser or phone settings, then come back here.</p>}
      {note && <p className="sub" role="status">{note}</p>}
      <div className="reveal" data-open={shown ? '' : undefined}>
        <div inert={!shown}>
          <fieldset className="flex min-w-0 flex-col gap-2 pb-1">
            <legend className="sub mb-2">Time</legend>
            <div className="choices across">
              {SLOTS.map(s => (
                <label key={s.slot} className="choice">
                  <input type="radio" name="reminderSlot" value={s.slot} checked={slot === s.slot} onChange={() => pick(s.slot)} />
                  <span>{s.name}</span><span className="sub text-sm font-normal">{s.time}</span>
                </label>
              ))}
            </div>
            <small className="sub">It can arrive up to an hour later.</small>
          </fieldset>
        </div>
      </div>
      {toast}
    </section>
  );
}
