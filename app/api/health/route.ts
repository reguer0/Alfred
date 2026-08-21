export async function GET() {
  return Response.json({
    status: "ok",
    service: "alfred-api",
    timestamp: new Date().toISOString(),
  });
}
