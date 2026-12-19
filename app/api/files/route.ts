import { readDb } from '@/lib/store';
import { deleteFile, storeUpload } from '@/lib/files';

export const maxDuration = 60;

export async function GET() {
  const db = await readDb();
  return Response.json({
    files: db.files
      .slice(-50)
      .reverse()
      .map((f) => ({
        id: f.id,
        name: f.name,
        mime: f.mime,
        size: f.size,
        chars: f.text.length,
        createdAt: f.createdAt,
      })),
  });
}

export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get('file');
  const conversationId = (form.get('conversationId') as string) || undefined;

  if (!(file instanceof File)) {
    return Response.json({ error: 'missing file field' }, { status: 400 });
  }
  if (file.size > 20 * 1024 * 1024) {
    return Response.json({ error: 'file too large (max 20 MB)' }, { status: 413 });
  }

  const record = await storeUpload({
    buffer: Buffer.from(await file.arrayBuffer()),
    name: file.name,
    mime: file.type,
    conversationId,
  });

  return Response.json({
    file: {
      id: record.id,
      name: record.name,
      mime: record.mime,
      size: record.size,
      chars: record.text.length,
      preview: record.text.slice(0, 400),
    },
  });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return Response.json({ error: 'id required' }, { status: 400 });
  return Response.json({ removed: await deleteFile(id) });
}
