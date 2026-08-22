import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { Db } from "@/lib/supabase/types";
import { BadRequestError, NotFoundError } from "@/lib/http/errors";

export async function jsonOk(data: unknown | Promise<unknown>, status = 200) {
  return Response.json({ data: await data }, { status });
}

export function jsonError(status: number, message: string, details?: unknown) {
  return Response.json({ error: message, details }, { status });
}

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new BadRequestError("Cuerpo JSON no válido");
  }
}

export async function withAuth(
  handler: (db: Db, userId: string) => Promise<Response> | Response
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) {
    return jsonError(401, "No autenticado");
  }

  try {
    const db = await createClient();
    return await handler(db, user.id);
  } catch (error) {
    if (error instanceof BadRequestError) {
      return jsonError(400, error.message);
    }
    if (error instanceof NotFoundError) {
      return jsonError(404, error.message);
    }
    console.error("Error inesperado en la API:", error);
    return jsonError(500, "Error interno del servidor");
  }
}
