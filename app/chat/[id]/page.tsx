import { notFound } from 'next/navigation';
import { ChatWorkspace } from '@/components/ChatWorkspace';
import { getConversation, getSettings } from '@/lib/store';
import { PROVIDERS, publicSettings, resolveModel } from '@/lib/providers';
import { listMemory } from '@/lib/memory';

export const dynamic = 'force-dynamic';

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const conversation = await getConversation(id);
  if (!conversation) notFound();

  const [settings, facts] = await Promise.all([getSettings(), listMemory()]);
  const model = resolveModel(settings);

  return (
    <ChatWorkspace
      conversation={{
        id: conversation.id,
        title: conversation.title,
        messages: conversation.messages,
      }}
      modelLabel={model?.label ?? 'no model'}
      providers={Object.entries(PROVIDERS).map(([key, meta]) => ({
        id: key,
        label: meta.label,
        models: meta.models,
        hint: meta.hint,
        ready: Boolean(process.env[meta.envKey]),
        keyless: meta.envKey === 'KILO_API_KEY' || key === 'ollama',
      }))}
      settings={publicSettings(settings)}
      memoryFacts={facts.map((f) => ({ id: f.id, text: f.text, tags: f.tags, createdAt: f.createdAt }))}
    />
  );
}
