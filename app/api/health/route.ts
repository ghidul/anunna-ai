import { usedMb } from '@/lib/mem';

export async function GET() {
  return Response.json({
    ok: true,
    uptime: Math.round(process.uptime()),
    memMb: await usedMb(),
    heapMb: Math.round(process.memoryUsage().heapUsed / 1_048_576),
  });
}
