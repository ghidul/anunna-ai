import { promises as fs } from 'node:fs';
import path from 'node:path';
import { assetPath } from '@/lib/engine/run';
import { readJson } from '@/lib/durable';

type Params = { params: Promise<{ id: string }> };

const TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
};

function serve(bytes: Uint8Array, ext: string) {
  return new Response(new Blob([bytes as BlobPart]), {
    headers: {
      'content-type': TYPES[ext] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    },
  });
}

export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  const name = new URL(req.url).searchParams.get('name');
  if (!name) return new Response('name required', { status: 400 });

  const target = assetPath(id, name);
  if (!target) return new Response('bad name', { status: 400 });

  try {
    const data = await fs.readFile(target);
    return serve(new Uint8Array(data), path.extname(target));
  } catch {
    const stored = await readJson<{ base64: string }>(`asset/${path.basename(id)}/${name}`);
    if (stored?.base64) {
      return serve(new Uint8Array(Buffer.from(stored.base64, 'base64')), path.extname(name));
    }
    return new Response('not found', { status: 404 });
  }
}
