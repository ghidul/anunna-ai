import { createConversation, listConversations } from '@/lib/store';

export async function GET() {
  return Response.json({ conversations: await listConversations() });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { title?: string };
  const convo = await createConversation(body.title?.slice(0, 80) || 'New chat');
  return Response.json({ conversation: convo });
}
