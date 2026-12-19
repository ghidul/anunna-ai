import { getSettings } from '@/lib/store';
import { resolveModel } from '@/lib/providers';
import { listRuns, saveRun, startReplication, type RunRecord } from '@/lib/engine/run';
import { assertPublicTarget } from '@/lib/engine/policy';
import { clientKey, rateLimit, tooMany } from '@/lib/ratelimit';
import { dispatchConfigured, dispatchCrawl } from '@/lib/crawl-dispatch';
import { randomUUID } from 'node:crypto';

export const maxDuration = 300;

const STAGES: [string, string][] = [
  ['policy', 'Crawl policy & robots.txt'],
  ['capture', 'Website Analyzer (Playwright)'],
  ['spec', 'Source + structure analyzer'],
  ['ai', 'AI architecture analyzer'],
  ['llm', 'LLM reasoning & copy pass'],
  ['render', 'Replication engine (codegen)'],
  ['test', 'Testing engine (browser checks)'],
];

function publicBase(req: Request) {
  const url = new URL(req.url);
  if (process.env.ANUNNA_PUBLIC_URL) return process.env.ANUNNA_PUBLIC_URL.replace(/\/$/, '');
  const host = req.headers.get('x-forwarded-host') ?? url.host;
  const proto = req.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '');
  return `${proto}://${host}`;
}

export async function GET() {
  return Response.json({ runs: await listRuns() });
}

export async function POST(req: Request) {
  const limit = rateLimit(clientKey(req, 'replicate'), 6, 10 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfter);

  const body = (await req.json().catch(() => ({}))) as { url?: string; useLLM?: boolean };
  if (!body.url) return Response.json({ error: 'url required' }, { status: 400 });

  try {
    await assertPublicTarget(body.url);
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 });
  }

  const settings = await getSettings();
  const resolved = resolveModel(settings);
  const useLLM = body.useLLM !== false && Boolean(resolved);

  if (dispatchConfigured()) {
    const id = `run_${randomUUID().slice(0, 8)}`;
    const queued: RunRecord = {
      id,
      url: body.url,
      slug: 'pending',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'running',
      llm: useLLM,
      remote: true,
      durationMs: 0,
      stages: STAGES.map(([sid, label]) => ({
        id: sid,
        label,
        status: 'pending' as const,
        detail: '',
        ms: 0,
      })),
      spec: null,
      report: null,
      capture: null,
      error: '',
    };
    queued.stages[0] = {
      ...queued.stages[0],
      status: 'running',
      detail: 'queued on a GitHub runner — this instance is only waiting',
    };

    const dispatched = await dispatchCrawl({
      runId: id,
      url: body.url,
      callback: publicBase(req),
      useLLM,
    });
    if (dispatched.ok) {
      await saveRun(queued);
      return Response.json({ run: queued });
    }
    console.warn(`dispatch failed, crawling locally: ${dispatched.reason}`);
  }

  const run = await startReplication(body.url, {
    model: useLLM ? resolved?.model ?? null : null,
  });

  return Response.json({ run });
}
