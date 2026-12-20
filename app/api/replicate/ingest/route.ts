import { saveRun, type RunRecord } from '@/lib/engine/run';
import { checkTicket } from '@/lib/crawl-dispatch';
import { writeJson } from '@/lib/durable';

export const maxDuration = 60;

type Body = {
  run_id?: string;
  key?: string;
  record?: RunRecord;
  assets?: Record<string, string>;
};

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Body;
  if (!body.run_id || !body.key || !body.record) {
    return Response.json({ error: 'run_id, key and record are required' }, { status: 400 });
  }

  const ticket = await checkTicket(body.run_id, body.key);
  if (!ticket.ok) return Response.json({ error: ticket.reason }, { status: 401 });

  const record = body.record;
  if (record.id !== body.run_id) {
    return Response.json({ error: 'run id mismatch' }, { status: 400 });
  }

  record.remote = true;
  await saveRun(record);

  for (const [name, encoded] of Object.entries(body.assets ?? {})) {
    if (!/^[\w.-]+\.(png|jpg|json|html)$/.test(name)) continue;
    if (encoded.length > 4_000_000) continue;
    await writeJson(`asset/${body.run_id}/${name}`, { base64: encoded });
  }

  return Response.json({ ok: true, status: record.status });
}
