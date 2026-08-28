import { taskActionsSchema } from "@/lib/tasks/schema";
import { runTaskAction } from "@/lib/tasks/service";
import { notifyTaskMoved } from "@/lib/notifications/task-moved";
import { jsonOk, parseJsonBody, withAuth } from "@/lib/http/api";
import { BadRequestError } from "@/lib/http/errors";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  const { id } = await params;

  return withAuth(async (db, userId) => {
    const parsed = taskActionsSchema.safeParse(await parseJsonBody(request));

    if (!parsed.success) {
      throw new BadRequestError(
        parsed.error.issues[0]?.message ?? "Acción no válida"
      );
    }

    const task = await runTaskAction(db, userId, id, parsed.data);

    // Movimiento desde el calendario: avisa por Telegram para estar al día.
    if (parsed.data.action === "move") {
      await notifyTaskMoved(db, userId, task);
    }

    return jsonOk(task);
  });
}
