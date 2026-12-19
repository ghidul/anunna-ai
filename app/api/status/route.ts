import { getSettings, readDb } from '@/lib/store';
import { resolveModel } from '@/lib/providers';
import { listRuns } from '@/lib/engine/run';

export async function GET() {
  const settings = await getSettings();
  const resolved = resolveModel(settings);
  const db = await readDb();
  const runs = await listRuns();

  return Response.json({
    model: resolved
      ? { connected: true, label: resolved.label }
      : { connected: false, label: 'none' },
    provider: settings.provider,
    counts: {
      conversations: db.conversations.length,
      memoryFacts: db.memory.length,
      files: db.files.length,
      runs: runs.length,
    },
    runs: runs.slice(0, 5),
  });
}
