import { redirect } from 'next/navigation';
import { createConversation } from '@/lib/store';

export const dynamic = 'force-dynamic';

export default async function NewChat() {
  const convo = await createConversation('New chat');
  redirect(`/chat/${convo.id}`);
}
