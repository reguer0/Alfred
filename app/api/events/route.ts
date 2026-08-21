import { createEventSchema, eventListQuerySchema } from "@/lib/events/schema";
import { createEvent, listEvents } from "@/lib/events/service";
import { jsonOk, parseJsonBody, withAuth, jsonError } from "@/lib/http/api";
import { BadRequestError } from "@/lib/http/errors";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = eventListQuerySchema.safeParse(Object.fromEntries(searchParams));

  if (!parsed.success) {
    return jsonError(400, "Parámetros de consulta no válidos", parsed.error.issues);
  }

  return withAuth((db, userId) => jsonOk(listEvents(db, userId, parsed.data)));
}

export async function POST(request: Request) {
  return withAuth(async (db, userId) => {
    const parsed = createEventSchema.safeParse(await parseJsonBody(request));

    if (!parsed.success) {
      throw new BadRequestError(
        parsed.error.issues[0]?.message ?? "Datos de evento no válidos"
      );
    }

    return jsonOk(await createEvent(db, userId, parsed.data), 201);
  });
}
