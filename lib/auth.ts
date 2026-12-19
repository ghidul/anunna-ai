export const AUTH_COOKIE = 'anunna_auth';

/** Stateless token: changing ANUNNA_PASSWORD invalidates every issued cookie. */
export async function authToken(password: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('anunna-ai'));
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function passwordFromEnv(): string {
  return process.env.ANUNNA_PASSWORD || process.env.AIRE_PASSWORD || '';
}
