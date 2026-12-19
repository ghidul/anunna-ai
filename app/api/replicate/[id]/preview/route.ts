import { promises as fs } from 'node:fs';
import path from 'node:path';
import { RUNS_DIR } from '@/lib/store';

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const file = path.join(RUNS_DIR, path.basename(id), 'replica.html');
  try {
    const html = await fs.readFile(file, 'utf8');
    return new Response(html, {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-frame-options': 'SAMEORIGIN',
      },
    });
  } catch {
    return new Response('replica not ready', { status: 404 });
  }
}
