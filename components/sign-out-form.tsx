'use client';

import { useRef } from 'react';
import { signOut } from '@/app/(app)/actions';
import { stopBgm } from '@/lib/sound';
import { dropDevice } from './push-device';

const DROP_WAIT_MS = 3000;

// Without JS the form still signs out; with JS it also forgets this device's saved rounds and its reminders first.
function forgetRounds() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (/^(quiz|quiz-save|quiz-answered|study):/.test(key)) localStorage.removeItem(key);
    }
  } catch {} // storage blocked: sign out anyway
}

export function SignOutForm({ className }: { className: string }) {
  const ready = useRef(false);
  async function submit(e: React.SyntheticEvent<HTMLFormElement>) {
    if (ready.current) return;
    e.preventDefault();
    const form = e.currentTarget;
    ready.current = true;
    forgetRounds();
    stopBgm();
    // The reminders are this user's, so they must not keep coming here. Never let that hold up signing out.
    await Promise.race([dropDevice(null).catch(() => {}), new Promise(done => setTimeout(done, DROP_WAIT_MS))]);
    form.requestSubmit();
  }
  return (
    <form action={signOut} onSubmit={submit}>
      <button type="submit" className={className}>Sign out</button>
    </form>
  );
}
