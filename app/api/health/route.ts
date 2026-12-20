import { limitMb, usedMb } from '@/lib/mem';

export async function GET() {
  return Response.json({
    ok: true,
    uptime: Math.round(process.uptime()),
    memMb: await usedMb(),
    limitMb: await limitMb(),
    heapMb: Math.round(process.memoryUsage().heapUsed / 1_048_576),
  });
}
