import { NextResponse, type NextRequest } from 'next/server';
import { AUTH_COOKIE, authToken, passwordFromEnv } from '@/lib/auth';

const PUBLIC = ['/login', '/api/auth', '/api/apk', '/api/health', '/api/replicate/ingest'];

export async function middleware(req: NextRequest) {
  const password = passwordFromEnv();
  if (!password) return NextResponse.next();

  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return NextResponse.next();
  }

  const cookie = req.cookies.get(AUTH_COOKIE)?.value;
  if (cookie && cookie === (await authToken(password))) return NextResponse.next();

  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg).*)'],
};
