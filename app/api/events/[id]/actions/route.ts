import { eventActionsSchema } from "@/lib/events/schema";
import { cancelEvent } from "@/lib/events/service";
import { jsonOk, parseJsonBody, withAuth } from "@/lib/http/api";
import { BadRequestError } from "@/lib/http/errors";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;

  return withAuth(async (db, userId) => {
    const parsed = eventActionsSchema.safeParse(await parseJsonBody(request));

    if (!parsed.success || parsed.data.action !== "cancel") {
      throw new BadRequestError("Acción no válida");
    }

    return jsonOk(await cancelEvent(db, userId, id));
  });
}
