/** Minimal client for the Python engine, usable from the Next.js workspace. */

export type Stage = { name: string; status: string; detail: string; ms: number };

export type Run = {
  id: string;
  url: string;
  status: 'running' | 'done' | 'failed';
  createdAt: string;
  durationMs?: number;
  stages: Stage[];
  error?: string;
  analysis?: Record<string, unknown>;
  spec?: Record<string, unknown>;
  report?: { passed: number; failed: number; checks: { name: string; ok: boolean }[] };
  project?: string;
};

const BASE = process.env.AIRE_BACKEND_URL ?? 'http://localhost:12001';

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!response.ok) throw new Error(`${path} failed: ${response.status} ${await response.text()}`);
  return (await response.json()) as T;
}

export function health() {
  return call<{ status: string; model: string }>('/health');
}

export function analyze(url: string) {
  return call<{ analysis: Record<string, unknown>; ai: Record<string, unknown> }>('/analyze', {
    method: 'POST',
    body: JSON.stringify({ url }),
  });
}

export function startReplication(url: string) {
  return call<{ run: Run }>('/replicate', { method: 'POST', body: JSON.stringify({ url }) }).then(
    (data) => data.run,
  );
}

export function getRun(id: string) {
  return call<{ run: Run }>(`/runs/${id}`).then((data) => data.run);
}

export async function pollRun(id: string, onUpdate?: (run: Run) => void): Promise<Run> {
  for (;;) {
    const run = await getRun(id);
    onUpdate?.(run);
    if (run.status !== 'running') return run;
    await new Promise((resolve) => setTimeout(resolve, 800));
  }
}

export function chat(message: string, docIds: string[] = [], useMemory = true) {
  return call<{ reply: string; model: string; memory: string[] }>('/chat', {
    method: 'POST',
    body: JSON.stringify({ message, docIds, useMemory }),
  });
}

export async function uploadDocument(file: File) {
  const body = new FormData();
  body.append('file', file);
  const response = await fetch(`${BASE}/documents`, { method: 'POST', body });
  if (!response.ok) throw new Error(`upload failed: ${response.status}`);
  return (await response.json()) as { document: { id: string; name: string }; preview: string };
}
