'use client';

import { startTransition } from 'react';
import { useRouter } from 'next/navigation';

// Any screen that fails to load: calm words, nothing lost, one way to retry.
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  return (
    <main className="flex flex-1 flex-col gap-4 p-4 pt-[calc(16px+env(safe-area-inset-top))] pb-6">
      <h1 className="text-[1.3rem]">This screen didn&rsquo;t load</h1>
      <div className="notice" role="alert">
        <div>
          Your progress is safe. Check your connection and try again.
          <button type="button" className="btn primary small" onClick={() => startTransition(() => { router.refresh(); reset(); })}>Try again</button>
        </div>
      </div>
    </main>
  );
}
