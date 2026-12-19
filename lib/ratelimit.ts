const buckets = new Map<string, number[]>();

export type LimitResult = { ok: boolean; retryAfter: number };

/** Fixed-window counter, per process. Good enough to stop a single client burning quota. */
export function rateLimit(key: string, max: number, windowMs: number): LimitResult {
  const now = Date.now();
  const hits = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= max) {
    buckets.set(key, hits);
    return { ok: false, retryAfter: Math.ceil((windowMs - (now - hits[0])) / 1000) };
  }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 5_000) {
    for (const [k, v] of buckets) if (!v.some((t) => now - t < windowMs)) buckets.delete(k);
  }
  return { ok: true, retryAfter: 0 };
}

export function clientKey(req: Request, scope: string) {
  const forwarded = req.headers.get('x-forwarded-for') ?? '';
  const ip = forwarded.split(',')[0].trim() || req.headers.get('x-real-ip') || 'local';
  return `${scope}:${ip}`;
}

export function tooMany(retryAfter: number) {
  return new Response(
    JSON.stringify({ error: `Too many requests. Try again in ${retryAfter}s.` }),
    {
      status: 429,
      headers: { 'content-type': 'application/json', 'retry-after': String(retryAfter) },
    },
  );
}
