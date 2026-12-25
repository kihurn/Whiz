'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Switch } from '@/components/switch';
import { useToast } from '@/components/toast';
import { setReminderSlotAction, testReminderAction } from '@/app/(app)/settings/actions';
import { dropDevice, syncDevice, turnOnDevice } from './push-device';

type Slot = 'morning' | 'afternoon' | 'evening';
type State = 'loading' | 'unconfigured' | 'install' | 'unsupported' | 'off' | 'on' | 'blocked';

const SLOTS: { slot: Slot; name: string; time: string }[] = [
  { slot: 'morning', name: 'Morning', time: '8 am' },
  { slot: 'afternoon', name: 'Afternoon', time: '1 pm' },
  { slot: 'evening', name: 'Evening', time: '7 pm' },
];

// What this browser can do, read fresh each time. Null: nothing to show yet.
async function detect(userId: string, vapidKey: string | null): Promise<State> {
  if (!vapidKey) return 'unconfigured';
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return 'install'; // iOS allows push only for an app on the Home Screen
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  // Offline: trust the browser.
  return await syncDevice(userId, vapidKey).catch(async () => Boolean(await (await navigator.serviceWorker.getRegistration('/sw.js'))?.pushManager.getSubscription())) ? 'on' : 'off';
}

// vapidKey is the public key, passed from a server component; null when reminders are not set up.
export function ReminderCard({ userId, vapidKey, slot: initialSlot }: { userId: string; vapidKey: string | null; slot: Slot }) {
  const [state, setState] = useState<State>(vapidKey ? 'loading' : 'unconfigured');
  const [slot, setSlot] = useState<Slot>(initialSlot);
  // The switch moves at the tap and stays there while the browser and the server answer.
  const [busy, setBusy] = useState<'on' | 'off' | null>(null);
  const busyNow = useRef(busy);
  const [note, setNote] = useState('');
  const [testing, setTesting] = useState(false);
  const { show, toast } = useToast();

  // Read on arrival and whenever she comes back to the app, since the permission may have changed in her phone settings.
  useEffect(() => {
    let live = true;
    const read = () => !busyNow.current && void detect(userId, vapidKey).then(next => { if (live && !busyNow.current) setState(next); });
    read();
    const visible = () => document.visibilityState === 'visible' && read();
    document.addEventListener('visibilitychange', visible);
    return () => { live = false; document.removeEventListener('visibilitychange', visible); };
  }, [userId, vapidKey]);

  // The permission prompt must come from this tap, so it is the first thing awaited.
  async function turnOn(): Promise<State> {
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'denied') return 'blocked';
      if (permission !== 'granted') { setNote('Allow notifications when your browser asks, then try again.'); return 'off'; }
      if (await turnOnDevice(userId, vapidKey!)) return 'on';
    } catch {}
    setNote('Reminders could not be turned on here. You can try again later.');
    return 'off';
  }

  async function turnOff(): Promise<State> {
    try {
      await dropDevice(userId); // if this throws the server still has it, so stay on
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

  async function test() {
    setTesting(true);
    setNote('');
    const result = await navigator.serviceWorker.ready
      .then(reg => reg.pushManager.getSubscription())
      .then(sub => testReminderAction(sub?.endpoint))
      .catch(() => 'failed' as const);
    if (result === 'gone') { // a retired device never comes back, so turning on must make a new one
      await dropDevice(userId).catch(() => {});
      setState('off');
    }
    setTesting(false);
    setNote({
      sent: 'Sent. If nothing shows up in a minute, check that notifications for Whiz are allowed and Focus or Do Not Disturb is off.',
      gone: 'This device was no longer signed up. Turn the reminder on again.',
      failed: 'The reminder could not be sent. Please try again later.',
    }[result]);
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
            <small className="sub">It can arrive an hour or more later, and is skipped once you reach your daily goal.</small>
            <button type="button" className="btn small self-start" disabled={testing} onClick={test}>{testing ? 'Sending…' : 'Send a test'}</button>
          </fieldset>
        </div>
      </div>
      {toast}
    </section>
  );
}
