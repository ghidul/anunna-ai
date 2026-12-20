import { promises as fs } from 'node:fs';
import path from 'node:path';
import { RUNS_DIR } from '@/lib/store';
import { getRun } from '@/lib/engine/run';
import { readJson } from '@/lib/durable';

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  const wanted = new URL(req.url).searchParams.get('p');
  const name = wanted && /^\d{1,3}$/.test(wanted) ? `page-${wanted}.html` : 'replica.html';
  const file = path.join(RUNS_DIR, path.basename(id), name);
  let html: string | null = null;
  try {
    html = await fs.readFile(file, 'utf8');
  } catch {
    html = name === 'replica.html' ? ((await getRun(id))?.replicaHtml ?? null) : null;
    if (!html) {
      const stored = await readJson<{ base64: string }>(`asset/${path.basename(id)}/${name}`);
      if (stored?.base64) html = Buffer.from(stored.base64, 'base64').toString('utf8');
    }
  }
  if (html) {
    // The stored links are file names for the zip; in the preview they resolve through this route.
    html = html.replace(/href="page-(\d+)\.html"/g, 'href="?p=$1"');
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
