import { addFact, listMemory, removeFact } from '@/lib/memory';

export async function GET() {
  return Response.json({ facts: await listMemory() });
}

export async function POST(req: Request) {
  const body = (await req.json()) as { text?: string; tags?: string[] };
  if (!body.text?.trim()) return Response.json({ error: 'text required' }, { status: 400 });
  const fact = await addFact(body.text, { tags: body.tags ?? ['manual'], source: 'manual' });
  return Response.json({ fact });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return Response.json({ error: 'id required' }, { status: 400 });
  return Response.json({ removed: await removeFact(id) });
}
