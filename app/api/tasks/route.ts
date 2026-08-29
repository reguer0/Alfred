import { createTaskSchema, taskListQuerySchema } from "@/lib/tasks/schema";
import { createTask, listTasks } from "@/lib/tasks/service";
import { notifyTaskCreated } from "@/lib/notifications/task-created";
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
    const rawBody = (await parseJsonBody(request)) as Record<string, unknown>;
    const parsed = createTaskSchema.safeParse(rawBody);

    if (!parsed.success) {
      throw new BadRequestError(
        parsed.error.issues[0]?.message ?? "Datos de tarea no válidos"
      );
    }

    const task = await createTask(db, userId, parsed.data);

    // Creada desde el calendario (clic en una hora vacía): avisa por Telegram.
    if (rawBody.source === "calendar") {
      await notifyTaskCreated(db, userId, task);
    }

    return jsonOk(task, 201);
  });
}
