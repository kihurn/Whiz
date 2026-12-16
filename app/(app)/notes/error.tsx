'use client';

import { NotesError } from '@/components/notes-error';

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return <NotesError reset={reset} />;
}
