export async function GET() {
  const { rss, heapUsed } = process.memoryUsage();
  return Response.json({
    ok: true,
    uptime: Math.round(process.uptime()),
    memMb: Math.round(rss / 1_048_576),
    heapMb: Math.round(heapUsed / 1_048_576),
  });
}
