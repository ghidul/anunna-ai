import { deleteConversation, getConversation, saveConversation, type StoredMessage } from '@/lib/store';

type Params = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  const conversation = await getConversation(id);
  if (!conversation) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json({ conversation });
}

export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;
  const body = (await req.json()) as { messages?: StoredMessage[]; title?: string };
  const conversation = await saveConversation(id, {
    messages: body.messages?.map((m) => ({
      id: m.id,
      role: m.role,
      parts: m.parts ?? [],
      createdAt: m.createdAt ?? new Date().toISOString(),
    })),
    title: body.title?.slice(0, 80),
  });
  if (!conversation) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json({ ok: true, messageCount: conversation.messages.length });
}

export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  const removed = await deleteConversation(id);
  return Response.json({ removed });
}
