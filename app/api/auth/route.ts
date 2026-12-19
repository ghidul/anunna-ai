import { NextResponse } from 'next/server';
import { AUTH_COOKIE, authToken, passwordFromEnv } from '@/lib/auth';

export async function POST(req: Request) {
  const password = passwordFromEnv();
  if (!password) return NextResponse.json({ ok: true, gate: false });

  const body = (await req.json().catch(() => ({}))) as { password?: string };
  if (!body.password || body.password !== password) {
    return NextResponse.json({ error: 'wrong password' }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true, gate: true });
  res.cookies.set(AUTH_COOKIE, await authToken(password), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(AUTH_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
