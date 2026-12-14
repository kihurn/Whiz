import { auth } from '@/lib/auth/server';

// The app signs in and out in server code, so only these two are open. Everything else,
// sign-up above all, is refused: several Better Auth endpoints can create accounts.
const open = new Set(['GET get-session', 'POST sign-out']);

type Context = { params: Promise<{ path: string[] }> };

async function handle(request: Request, context: Context) {
  const path = (await context.params).path.join('/');
  if (!open.has(`${request.method} ${path}`)) return new Response(null, { status: 404 });
  return auth().handler()[request.method as 'GET' | 'POST'](request, context);
}

export { handle as GET, handle as POST };
