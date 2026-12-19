import { getSettings, saveSettings, type Settings } from '@/lib/store';
import { PROVIDERS, publicSettings } from '@/lib/providers';

export async function GET() {
  const settings = await getSettings();
  return Response.json({
    settings: publicSettings(settings),
    providers: Object.entries(PROVIDERS).map(([id, meta]) => ({
      id,
      label: meta.label,
      models: meta.models,
      hint: meta.hint,
    })),
  });
}

export async function POST(req: Request) {
  const body = (await req.json()) as Partial<Settings>;
  const patch: Partial<Settings> = {};
  if (body.provider) patch.provider = body.provider;
  if (typeof body.model === 'string') patch.model = body.model.trim().slice(0, 80);
  if (typeof body.baseURL === 'string') patch.baseURL = body.baseURL.trim().slice(0, 200);
  if (typeof body.apiKey === 'string' && body.apiKey.trim()) patch.apiKey = body.apiKey.trim();

  const settings = await saveSettings(patch);
  return Response.json({ settings: publicSettings(settings) });
}

export async function DELETE() {
  const settings = await saveSettings({ apiKey: '', provider: 'none', model: '' });
  return Response.json({ settings: publicSettings(settings) });
}
