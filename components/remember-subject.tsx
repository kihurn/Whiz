'use client';

import { useEffect } from 'react';

export const SUBJECT_COOKIE = 'whiz-subject';

// The path being viewed becomes the learner's current subject. A cookie, so the server can read it
// for Practice. The server re-checks it belongs to the signed-in user before using it.
export function RememberSubject({ id }: { id: string }) {
  useEffect(() => {
    document.cookie = `${SUBJECT_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`;
  }, [id]);
  return null;
}
