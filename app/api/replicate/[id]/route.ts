import { getRun } from '@/lib/engine/run';

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const run = await getRun(id);
  if (!run) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json({ run });
}
