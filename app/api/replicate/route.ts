import { getSettings } from '@/lib/store';
import { resolveModel } from '@/lib/providers';
import { listRuns, startReplication } from '@/lib/engine/run';
import { assertPublicTarget } from '@/lib/engine/policy';

export const maxDuration = 300;

export async function GET() {
  return Response.json({ runs: await listRuns() });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { url?: string; useLLM?: boolean };
  if (!body.url) return Response.json({ error: 'url required' }, { status: 400 });

  try {
    await assertPublicTarget(body.url);
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 400 });
  }

  const settings = await getSettings();
  const resolved = resolveModel(settings);
  const run = await startReplication(body.url, {
    model: body.useLLM === false ? null : resolved?.model ?? null,
  });

  return Response.json({ run });
}
