'use client';

import { signOut } from '@/app/(app)/actions';

// Without JS the form still signs out; with JS it also forgets this device's saved rounds first.
function forgetRounds() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (/^(quiz|quiz-save|quiz-answered|study):/.test(key)) localStorage.removeItem(key);
    }
  } catch {} // storage blocked: sign out anyway
}

export function SignOutForm({ className }: { className: string }) {
  return (
    <form action={signOut} onSubmit={forgetRounds}>
      <button type="submit" className={className}>Sign out</button>
    </form>
  );
}
