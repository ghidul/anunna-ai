import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const dynamic = 'force-dynamic';

export async function GET() {
  const file = await readFile(path.join(process.cwd(), 'public', 'anunna-ai-1.4.apk'));
  return new Response(new Uint8Array(file), {
    headers: {
      'content-type': 'application/vnd.android.package-archive',
      'content-disposition': 'attachment; filename="anunna-ai-1.4.apk"',
      'content-length': String(file.byteLength),
    },
  });
}
