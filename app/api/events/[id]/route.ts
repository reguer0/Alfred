import { updateEventSchema } from "@/lib/events/schema";
import { deleteEvent, getEvent, updateEvent } from "@/lib/events/service";
import { jsonOk, parseJsonBody, withAuth } from "@/lib/http/api";
import { BadRequestError } from "@/lib/http/errors";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;

  return withAuth((db, userId) => jsonOk(getEvent(db, userId, id)));
}

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;

  return withAuth(async (db, userId) => {
    const parsed = updateEventSchema.safeParse(await parseJsonBody(request));

    if (!parsed.success) {
      throw new BadRequestError(
        parsed.error.issues[0]?.message ?? "Datos de evento no válidos"
      );
    }

    return jsonOk(await updateEvent(db, userId, id, parsed.data));
  });
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;

  return withAuth(async (db, userId) => {
    await deleteEvent(db, userId, id);
    return jsonOk({ deleted: true });
  });
}
