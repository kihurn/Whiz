'use client';

import { useActionState, useEffect, useRef } from 'react';
import { signIn, type LoginState } from './actions';

const input = 'min-h-11 rounded-lg border px-3 text-base';

export function LoginForm() {
  const [state, action, pending] = useActionState(signIn, { email: '' } as LoginState);
  const tzRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (tzRef.current) {
      tzRef.current.value = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
    }
  }, []);

  return (
    <form action={action} className="flex w-full max-w-xs flex-col gap-3">
      <input ref={tzRef} type="hidden" name="timezone" defaultValue="" />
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
      {state.message && (
        <p role="alert" className="text-sm font-medium text-[#7D2E2E]">
          {state.message}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn primary min-h-11">
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
