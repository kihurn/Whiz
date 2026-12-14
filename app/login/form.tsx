'use client';

import { useActionState } from 'react';
import { signIn, type LoginState } from './actions';

const input = 'min-h-11 rounded-lg border px-3 text-base';

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, { email: '' } as LoginState);

  function submit(form: FormData) {
    form.set('timezone', Intl.DateTimeFormat().resolvedOptions().timeZone);
    action(form);
  }

  return (
    <form action={submit} className="flex w-full max-w-xs flex-col gap-3">
      <label htmlFor="email">Email</label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={state.email}
        className={input}
      />
      <label htmlFor="password">Password</label>
      <input
        id="password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        className={input}
      />
      {state.error && <p role="alert">{state.error}</p>}
      <button type="submit" disabled={pending} className="min-h-11 rounded-lg border font-semibold">
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
