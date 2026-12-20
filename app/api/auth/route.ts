import { NextResponse } from 'next/server';
import { AUTH_COOKIE, authToken, passwordFromEnv } from '@/lib/auth';

async function readPassword(req: Request): Promise<string | null> {
  const type = req.headers.get('content-type') || '';
  if (type.includes('form-urlencoded') || type.includes('multipart/form-data')) {
    const form = await req.formData().catch(() => null);
    const value = form?.get('password');
    return typeof value === 'string' ? value : null;
  }
  const body = (await req.json().catch(() => ({}))) as { password?: string };
  return body.password ?? null;
}

export async function POST(req: Request) {
  const password = passwordFromEnv();
  const type = req.headers.get('content-type') || '';
  const html = !type.includes('application/json');
  const given = await readPassword(req);

  // Behind Render's proxy req.url carries the internal host, so keep the redirect relative.
  const seeOther = (location: string) => new NextResponse(null, { status: 303, headers: { location } });

  if (!password) {
    return html ? seeOther('/') : NextResponse.json({ ok: true, gate: false });
  }
  if (!given || given !== password) {
    if (html) return seeOther('/login?e=1');
    return NextResponse.json({ error: 'wrong password' }, { status: 401 });
  }

  const target = html ? seeOther('/') : NextResponse.json({ ok: true, gate: true });
  target.cookies.set(AUTH_COOKIE, await authToken(password), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return target;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(AUTH_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
