import { createTaskSchema, taskListQuerySchema } from "@/lib/tasks/schema";
import { createTask, listTasks } from "@/lib/tasks/service";
import {
  jsonOk,
  parseJsonBody,
  withAuth,
  jsonError,
} from "@/lib/http/api";
import { BadRequestError } from "@/lib/http/errors";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = taskListQuerySchema.safeParse(Object.fromEntries(searchParams));

  if (!parsed.success) {
    return jsonError(400, "Parámetros de consulta no válidos", parsed.error.issues);
  }

  return withAuth((db, userId) => jsonOk(listTasks(db, userId, parsed.data)));
}

export async function POST(request: Request) {
  return withAuth(async (db, userId) => {
    const parsed = createTaskSchema.safeParse(await parseJsonBody(request));

    if (!parsed.success) {
      throw new BadRequestError(
        parsed.error.issues[0]?.message ?? "Datos de tarea no válidos"
      );
    }

    return jsonOk(await createTask(db, userId, parsed.data), 201);
  });
}
