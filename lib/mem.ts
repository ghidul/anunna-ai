import { promises as fs } from 'node:fs';

/**
 * Resident memory for the whole container, not just the Node heap: Chromium runs
 * as a child process and is what usually pushes the instance over its limit.
 * `anon` excludes reclaimable page cache, which the kernel would drop before OOM.
 */
export async function usedMb(): Promise<number> {
  try {
    const stat = await fs.readFile('/sys/fs/cgroup/memory.stat', 'utf8');
    const anon = stat.match(/^anon\s+(\d+)/m);
    if (anon) return Math.round(Number(anon[1]) / 1_048_576);
  } catch {}
  for (const file of ['/sys/fs/cgroup/memory.current', '/sys/fs/cgroup/memory/memory.usage_in_bytes']) {
    try {
      const n = Number((await fs.readFile(file, 'utf8')).trim());
      if (Number.isFinite(n) && n > 0) return Math.round(n / 1_048_576);
    } catch {}
  }
  return Math.round(process.memoryUsage().rss / 1_048_576);
}
