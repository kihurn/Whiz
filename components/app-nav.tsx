'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

// `on` lists the path prefixes that light each tab.
const LINKS = [
  { href: '/', label: 'Subjects', on: ['/', '/path'] },
  { href: '/practice', label: 'Practice', on: ['/practice', '/train'] },
  { href: '/settings', label: 'Settings', on: ['/settings'] },
];

// Hidden while a quiz or test is running; they keep their own full-screen layout.
const HIDDEN = ['/quiz', '/test', '/install'];

export function AppNav() {
  const path = usePathname();
  if (HIDDEN.some(p => path === p || path.startsWith(`${p}/`))) return null;
  return (
    <nav aria-label="Main" className="sticky bottom-0 z-5 mt-auto flex justify-center gap-1 border-t-2 border-(--border-default) bg-(--bg-canvas) px-3 pt-2 pb-[calc(8px+env(safe-area-inset-bottom))]">
      {LINKS.map(l => {
        const here = l.on.some(p => (p === '/' ? path === '/' : path === p || path.startsWith(`${p}/`)));
        return (
          <Link key={l.href} href={l.href} aria-current={here ? 'page' : undefined}
            className={`flex select-none transition-transform active:scale-95 min-h-11 flex-1 items-center justify-center rounded-xl px-2 font-bold ${here ? 'bg-(--green-tint) text-(--green-ink)' : 'sub'}`}>
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
