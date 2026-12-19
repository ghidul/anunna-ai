import { randomBytes } from 'node:crypto';
import { readJson, writeJson } from './durable';

export type DispatchTicket = { runId: string; key: string; url: string; createdAt: string };

const KEY_TTL_MS = 6 * 60 * 60_000;

export function dispatchConfigured() {
  return Boolean(process.env.GH_CRAWL_TOKEN);
}

/** Hands one run to a GitHub runner, which has gigabytes of memory to give Chromium. */
export async function dispatchCrawl(input: {
  runId: string;
  url: string;
  callback: string;
  useLLM: boolean;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const token = process.env.GH_CRAWL_TOKEN;
  const repo = process.env.GH_CRAWL_REPO || 'ghidul/anunna-ai';
  if (!token) return { ok: false, reason: 'no GH_CRAWL_TOKEN configured' };

  const key = randomBytes(24).toString('hex');
  const res = await fetch(
    `https://api.github.com/repos/${repo}/actions/workflows/${process.env.GH_CRAWL_WORKFLOW || 'crawl.yml'}/dispatches`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'content-type': 'application/json',
        'user-agent': 'anunna-ai',
      },
      body: JSON.stringify({
        ref: process.env.GH_CRAWL_REF || 'main',
        inputs: {
          url: input.url,
          run_id: input.runId,
          key,
          callback: input.callback,
          model: input.useLLM ? '1' : '0',
        },
      }),
    },
  );

  if (!res.ok) {
    return { ok: false, reason: `GitHub said ${res.status}: ${(await res.text()).slice(0, 160)}` };
  }

  await writeJson(`dispatch/${input.runId}`, {
    runId: input.runId,
    key,
    url: input.url,
    createdAt: new Date().toISOString(),
  } satisfies DispatchTicket);
  return { ok: true };
}

export async function checkTicket(runId: string, key: string) {
  const ticket = await readJson<DispatchTicket>(`dispatch/${runId}`);
  if (!ticket) return { ok: false as const, reason: 'unknown run' };
  if (Date.now() - Date.parse(ticket.createdAt) > KEY_TTL_MS) {
    return { ok: false as const, reason: 'ticket expired' };
  }
  if (ticket.key !== key) return { ok: false as const, reason: 'bad key' };
  return { ok: true as const, ticket };
}
