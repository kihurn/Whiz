'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [{ href: '/', label: 'Home' }, { href: '/settings', label: 'Settings' }];

// Only on the two top-level screens: the path and the rounds keep their own full-screen layout.
export function AppNav() {
  const path = usePathname();
  if (!LINKS.some(l => l.href === path)) return null;
  return (
    <nav aria-label="Main" className="sticky bottom-0 mt-auto flex justify-center gap-2 bg-(--bg-canvas) px-3 pt-2 pb-[calc(8px+env(safe-area-inset-bottom))]">
      {LINKS.map(l => (
        <Link key={l.href} href={l.href} aria-current={l.href === path ? 'page' : undefined}
          className={`flex select-none transition-transform active:scale-95 min-h-11 min-w-28 items-center justify-center rounded-xl px-4 font-bold ${l.href === path ? 'text-(--green-ink)' : 'sub'}`}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
