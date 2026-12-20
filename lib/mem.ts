import { promises as fs } from 'node:fs';

async function readFirst(paths: string[]): Promise<string | null> {
  for (const p of paths) {
    try {
      return await fs.readFile(p, 'utf8');
    } catch {}
  }
  return null;
}

/**
 * Resident memory for the whole container, not just the Node heap: Chromium runs
 * as a child process and is what usually pushes the instance over its limit.
 * `anon` excludes reclaimable page cache, which the kernel would drop before OOM.
 */
export async function usedMb(): Promise<number> {
  const stat = await readFirst(['/sys/fs/cgroup/memory.stat', '/sys/fs/cgroup/memory/memory.stat']);
  const anon = stat?.match(/^anon\s+(\d+)/m);
  if (anon) return Math.round(Number(anon[1]) / 1_048_576);
  return Math.round(process.memoryUsage().rss / 1_048_576);
}

export async function limitMb(): Promise<number> {
  const raw = (
    await readFirst(['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory/memory.limit_in_bytes'])
  )?.trim();
  if (!raw || raw === 'max') return Number.POSITIVE_INFINITY;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n / 1_048_576) : Number.POSITIVE_INFINITY;
}
