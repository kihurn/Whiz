import type { NextRequest } from 'next/server';
import { auth } from '@/lib/auth/server';

export function proxy(request: NextRequest) {
  return auth().middleware({ loginUrl: '/login' })(request);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|manifest.webmanifest|sw.js|offline.html|pdf[.]worker[.]min[.]mjs|mascot/|api/cron/|api/jobs/run).*)'],
};
