export async function GET() {
  return Response.json({ ok: true, uptime: Math.round(process.uptime()) });
}
