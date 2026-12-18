'use client';

import { NotesError } from '@/components/notes-error';

export default function NotesErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <NotesError reset={reset} />;
}
