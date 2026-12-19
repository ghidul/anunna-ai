import { promises as fs } from 'node:fs';
import path from 'node:path';
import { assetPath } from '@/lib/engine/run';

type Params = { params: Promise<{ id: string }> };

const TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
};

export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  const name = new URL(req.url).searchParams.get('name');
  if (!name) return new Response('name required', { status: 400 });

  const target = assetPath(id, name);
  if (!target) return new Response('bad name', { status: 400 });

  try {
    const data = await fs.readFile(target);
    return new Response(new Uint8Array(data), {
      headers: {
        'content-type': TYPES[path.extname(target)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
      },
    });
  } catch {
    return new Response('not found', { status: 404 });
  }
}
