import type { ReactNode } from 'react';

// Smooth route transition wrapper that settles cleanly without leaving a persistent transform (preserving position: sticky).
export default function AppTemplate({ children }: Readonly<{ children: ReactNode }>) {
  return <div className="page-enter flex min-h-0 flex-1 flex-col">{children}</div>;
}
