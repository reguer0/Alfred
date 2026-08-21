import { updateSettingsSchema } from "@/lib/settings/schema";
import { getSettings, updateSettings } from "@/lib/settings/service";
import { jsonOk, parseJsonBody, withAuth } from "@/lib/http/api";
import { BadRequestError } from "@/lib/http/errors";

export async function GET() {
  return withAuth((db, userId) => jsonOk(getSettings(db, userId)));
}

export async function PATCH(request: Request) {
  return withAuth(async (db, userId) => {
    const parsed = updateSettingsSchema.safeParse(await parseJsonBody(request));

    if (!parsed.success) {
      throw new BadRequestError(
        parsed.error.issues[0]?.message ?? "Configuración no válida"
      );
    }

    return jsonOk(await updateSettings(db, userId, parsed.data));
  });
}
