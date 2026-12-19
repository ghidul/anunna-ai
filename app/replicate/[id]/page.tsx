import { notFound } from 'next/navigation';
import { ReplicateConsole } from '@/components/ReplicateConsole';
import { getRun } from '@/lib/engine/run';

export const dynamic = 'force-dynamic';

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const run = await getRun(id);
  if (!run) notFound();
  return <ReplicateConsole initialRun={run as never} />;
}
