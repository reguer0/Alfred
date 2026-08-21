import { updateTaskSchema } from "@/lib/tasks/schema";
import { deleteTask, getTask, updateTask } from "@/lib/tasks/service";
import { jsonOk, parseJsonBody, withAuth } from "@/lib/http/api";
import { BadRequestError } from "@/lib/http/errors";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;

  return withAuth((db, userId) => jsonOk(getTask(db, userId, id)));
}

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;

  return withAuth(async (db, userId) => {
    const parsed = updateTaskSchema.safeParse(await parseJsonBody(request));

    if (!parsed.success) {
      throw new BadRequestError(
        parsed.error.issues[0]?.message ?? "Datos de tarea no válidos"
      );
    }

    return jsonOk(await updateTask(db, userId, id, parsed.data));
  });
}

export async function DELETE(_request: Request, { params }: Context) {
  const { id } = await params;

  return withAuth(async (db, userId) => {
    await deleteTask(db, userId, id);
    return jsonOk({ deleted: true });
  });
}
