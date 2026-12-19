import { promises as fs } from 'node:fs';
import path from 'node:path';
import { RUNS_DIR } from '@/lib/store';
import { getRun } from '@/lib/engine/run';

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const file = path.join(RUNS_DIR, path.basename(id), 'replica.html');
  let html: string | null = null;
  try {
    html = await fs.readFile(file, 'utf8');
  } catch {
    html = (await getRun(id))?.replicaHtml ?? null;
  }
  if (html) {
    return new Response(html, {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-frame-options': 'SAMEORIGIN',
      },
    });
  }
  return new Response('replica not ready', { status: 404 });
}
