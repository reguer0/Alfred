import type { Db } from "@/lib/supabase/types";
import { BadRequestError, NotFoundError } from "@/lib/http/errors";
import { logActivity } from "@/lib/activity/service";
import { rowToTask } from "@/lib/tasks/mapper";
import {
  taskIdSchema,
  type CreateTaskInput,
  type TaskActionsInput,
  type TaskListQuery,
  type UpdateTaskInput,
} from "@/lib/tasks/schema";
import {
  ACTIVE_TASK_STATUSES,
  type Task,
  type TaskPriority,
  type TaskRecurrence,
} from "@/lib/types";
import { toIsoOrNull } from "@/lib/utils/date";
import type { Database } from "@/lib/types/database";

const UNIQUE_VIOLATION = "23505";

function toDate(value: Date | string | null | undefined): string | null {
  return toIsoOrNull(value);
}

export async function listTasks(
  db: Db,
  userId: string,
  filters: TaskListQuery = {}
): Promise<Task[]> {
  let query = db.from("tasks").select("*").order("created_at", { ascending: false });

  if (filters.status) {
    query = query.eq("status", filters.status);
  }
  if (filters.overdue) {
    query = query
      .in("status", [...ACTIVE_TASK_STATUSES])
      .not("deadline", "is", null)
      .lt("deadline", new Date().toISOString());
  }
  if (filters.from) {
    // Solapamiento con [from, to): cuentan también las tareas que empezaron
    // antes de `from` pero siguen en curso dentro de la ventana. Sin fin se
    // tratan como puntuales (entran solo si empiezan en la ventana).
    const fromSec = new Date(filters.from).toISOString().slice(0, 19) + "Z";
    query = query.or(
      `scheduled_start.gte.${fromSec},scheduled_end.gte.${fromSec}`
    );
  }
  if (filters.to) {
    query = query.lt("scheduled_start", new Date(filters.to).toISOString());
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message);
  }

  return data.map(rowToTask);
}

export async function getTask(db: Db, userId: string, id: string): Promise<Task> {
  const parsedId = taskIdSchema.parse(id);

  const { data, error } = await db
    .from("tasks")
    .select("*")
    .eq("id", parsedId)
    .eq("user_id", userId)
    .single();

  if (error || !data) {
    throw new NotFoundError("Tarea no encontrada");
  }

  return rowToTask(data);
}

export async function createTask(
  db: Db,
  userId: string,
  input: CreateTaskInput
): Promise<Task> {
  // Subtareas: el padre debe existir, ser del usuario y no ser a su vez
  // una subtarea (máximo un nivel de anidación).
  if (input.parentTaskId) {
    const parent = await getTask(db, userId, input.parentTaskId);
    if (parent.parentTaskId) {
      throw new BadRequestError("Una subtarea no puede tener más subtareas");
    }
  }

  const { data, error } = await db
    .from("tasks")
    .insert({
      user_id: userId,
      title: input.title,
      description: input.description ?? null,
      status: input.status,
      estimated_minutes: input.estimatedMinutes ?? null,
      scheduled_start: toDate(input.scheduledStart),
      scheduled_end: toDate(input.scheduledEnd),
      deadline: toDate(input.deadline),
      priority: input.priority,
      recurrence: input.recurrence ?? null,
      parent_task_id: input.parentTaskId ?? null,
      reminder_minutes: input.reminderMinutes ?? null,
      remind_at_start: input.remindAtStart ?? true,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "No se pudo crear la tarea");
  }

  await logActivity(db, { userId, action: "TASK_CREATED", taskId: data.id });

  if (data.scheduled_start) {
    await logActivity(db, {
      userId,
      action: "TASK_SCHEDULED",
      taskId: data.id,
      metadata: { scheduled_start: data.scheduled_start },
    });
  }

  return rowToTask(data);
}

export async function updateTask(
  db: Db,
  userId: string,
  id: string,
  patch: UpdateTaskInput
): Promise<Task> {
  const current = await getTask(db, userId, id);

  const updates: Database["public"]["Tables"]["tasks"]["Update"] = {};
  if (patch.title !== undefined) updates.title = patch.title;
  if (patch.description !== undefined)
    updates.description = patch.description ?? null;
  if (patch.status !== undefined) updates.status = patch.status;
  if (patch.estimatedMinutes !== undefined)
    updates.estimated_minutes = patch.estimatedMinutes ?? null;
  if (patch.scheduledStart !== undefined)
    updates.scheduled_start = toDate(patch.scheduledStart);
  if (patch.scheduledEnd !== undefined)
    updates.scheduled_end = toDate(patch.scheduledEnd);
  if (patch.deadline !== undefined) updates.deadline = toDate(patch.deadline);
  if (patch.priority !== undefined) updates.priority = patch.priority;
  if (patch.recurrence !== undefined)
    updates.recurrence = patch.recurrence ?? null;
  if (patch.reminderMinutes !== undefined)
    updates.reminder_minutes = patch.reminderMinutes ?? null;
  if (patch.remindAtStart !== undefined)
    updates.remind_at_start = patch.remindAtStart ?? true;

  // Un PATCH parcial puede romper el invariante end > start incluso si solo
  // llega un campo (p. ej. bajar scheduledEnd por debajo del inicio actual).
  const effectiveStart =
    updates.scheduled_start !== undefined ? updates.scheduled_start : current.scheduledStart;
  const effectiveEnd =
    updates.scheduled_end !== undefined ? updates.scheduled_end : current.scheduledEnd;
  if (
    effectiveStart &&
    effectiveEnd &&
    new Date(effectiveEnd) <= new Date(effectiveStart)
  ) {
    throw new BadRequestError("El fin debe ser posterior al inicio");
  }

  const { data, error } = await db
    .from("tasks")
    .update(updates)
    .eq("id", current.id)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "No se pudo actualizar la tarea");
  }

  await logActivity(db, {
    userId,
    action: "TASK_UPDATED",
    taskId: current.id,
    metadata: { fields: Object.keys(updates) },
  });

  return rowToTask(data);
}

export async function completeTask(
  db: Db,
  userId: string,
  id: string
): Promise<Task> {
  const current = await getTask(db, userId, id);

  if (current.status === "COMPLETED") {
    throw new BadRequestError("La tarea ya está completada");
  }
  if (current.status === "CANCELLED") {
    throw new BadRequestError("La tarea está cancelada");
  }

  const { data, error } = await db
    .from("tasks")
    .update({ status: "COMPLETED", completed_at: new Date().toISOString() })
    .eq("id", current.id)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "No se pudo completar la tarea");
  }

  await logActivity(db, { userId, action: "TASK_COMPLETED", taskId: current.id });

  const completed = rowToTask(data);
  const { recurrence, scheduledStart } = completed;
  if (recurrence && scheduledStart) {
    await createNextRecurrence(db, userId, { ...completed, recurrence, scheduledStart });
  }

  return completed;
}

type Recurrence = NonNullable<UpdateTaskInput["recurrence"]>;

export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

export function advanceOccurrence(from: Date, recurrence: Recurrence): Date {
  const next = new Date(from);

  if (recurrence === "DAILY") {
    next.setUTCDate(next.getUTCDate() + 1);
  } else if (recurrence === "WEEKLY") {
    next.setUTCDate(next.getUTCDate() + 7);
  } else {
    const dayOfMonth = next.getUTCDate();
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + 1);
    next.setUTCDate(Math.min(dayOfMonth, daysInMonth(next.getUTCFullYear(), next.getUTCMonth())));
  }

  return next;
}

/**
 * Datos mínimos de una serie recurrente para generar sus instancias.
 * `id` es siempre el ancla de la serie; `seriesId` lo usan las instancias
 * generadas al ser completadas.
 */
export interface RecurrenceSeed {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  estimatedMinutes: number | null;
  scheduledStart: string;
  scheduledEnd: string | null;
  deadline: string | null;
  priority: TaskPriority;
  recurrence: TaskRecurrence;
  parentTaskId: string | null;
  reminderMinutes: number | null;
  remindAtStart: boolean;
  seriesId: string | null;
}

/** Crea una instancia de la serie y registra su actividad. */
export async function insertOccurrence(
  db: Db,
  seed: RecurrenceSeed,
  nextStart: Date,
  seriesAnchor: string
): Promise<void> {
  const durationMs =
    seed.scheduledEnd !== null
      ? new Date(seed.scheduledEnd).getTime() -
        new Date(seed.scheduledStart).getTime()
      : null;

  const { data, error } = await db
    .from("tasks")
    .insert({
      user_id: seed.userId,
      title: seed.title,
      description: seed.description,
      status: "PENDING",
      estimated_minutes: seed.estimatedMinutes,
      scheduled_start: nextStart.toISOString(),
      scheduled_end:
        durationMs !== null
          ? new Date(nextStart.getTime() + durationMs).toISOString()
          : null,
      deadline: seed.deadline,
      priority: seed.priority,
      recurrence: seed.recurrence,
      parent_task_id: seed.parentTaskId,
      reminder_minutes: seed.reminderMinutes,
      remind_at_start: seed.remindAtStart,
      series_id: seriesAnchor,
    })
    .select("id")
    .single();

  if (error) {
    // El índice único (series_id, scheduled_start) impide duplicados por
    // carrera entre el escaneo y el completado; aquí no es un error real.
    if (error.code === UNIQUE_VIOLATION) return;
    throw new Error(error?.message ?? "No se pudo generar la siguiente repetición");
  }

  if (!data) {
    throw new Error("No se pudo generar la siguiente repetición");
  }

  await logActivity(db, {
    userId: seed.userId,
    action: "TASK_CREATED",
    taskId: data.id,
    metadata: { recurrenceOf: seriesAnchor },
  });
}

/** Fechas ya materializadas de una serie (ancla + sus instancias). */
export async function occurrenceDates(
  db: Db,
  seriesAnchor: string
): Promise<Set<string>> {
  const { data, error } = await db
    .from("tasks")
    .select("scheduled_start")
    .or(`id.eq.${seriesAnchor},series_id.eq.${seriesAnchor}`)
    .not("scheduled_start", "is", null);

  if (error) {
    throw new Error(error.message);
  }

  return new Set(data.flatMap((row) => (row.scheduled_start ? [row.scheduled_start] : [])));
}

async function createNextRecurrence(
  db: Db,
  userId: string,
  completed: Task & { scheduledStart: string; recurrence: TaskRecurrence }
): Promise<void> {
  const seriesAnchor = completed.seriesId ?? completed.id;

  const start = new Date(completed.scheduledStart);
  let nextStart = start;
  do {
    nextStart = advanceOccurrence(nextStart, completed.recurrence);
  } while (nextStart.getTime() <= Date.now());

  // Si el escaneo ya materializó esa fecha, no duplicar.
  const existing = await occurrenceDates(db, seriesAnchor);
  if (existing.has(nextStart.toISOString())) {
    return;
  }

  await insertOccurrence(db, { ...completed, seriesId: null }, nextStart, seriesAnchor);
}

export async function cancelTask(
  db: Db,
  userId: string,
  id: string
): Promise<Task> {
  const current = await getTask(db, userId, id);

  if (current.status === "CANCELLED") {
    throw new BadRequestError("La tarea ya está cancelada");
  }
  if (current.status === "COMPLETED") {
    throw new BadRequestError("La tarea ya está completada");
  }

  const { data, error } = await db
    .from("tasks")
    .update({ status: "CANCELLED", cancelled_at: new Date().toISOString() })
    .eq("id", current.id)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "No se pudo cancelar la tarea");
  }

  await logActivity(db, { userId, action: "TASK_CANCELLED", taskId: current.id });

  return rowToTask(data);
}

export async function startTask(db: Db, userId: string, id: string): Promise<Task> {
  const current = await getTask(db, userId, id);

  if (current.status !== "PENDING") {
    throw new BadRequestError("Solo se pueden iniciar tareas pendientes");
  }

  const { data, error } = await db
    .from("tasks")
    .update({ status: "IN_PROGRESS" })
    .eq("id", current.id)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "No se pudo iniciar la tarea");
  }

  await logActivity(db, { userId, action: "TASK_STARTED", taskId: current.id });

  return rowToTask(data);
}

type RescheduleInput = Extract<TaskActionsInput, { action: "postpone" | "move" }>;

async function reschedule(
  db: Db,
  userId: string,
  id: string,
  input: RescheduleInput,
  action: "postpone" | "move"
): Promise<Task> {
  const current = await getTask(db, userId, id);

  let newStart: Date;
  let newEnd: Date | null = null;

  const previousDurationMs =
    current.scheduledStart && current.scheduledEnd
      ? new Date(current.scheduledEnd).getTime() -
        new Date(current.scheduledStart).getTime()
      : null;

  if (input.action === "move") {
    newStart = new Date(input.newStart);
    if (input.newEnd) {
      newEnd = new Date(input.newEnd);
    } else if (previousDurationMs !== null) {
      newEnd = new Date(newStart.getTime() + previousDurationMs);
    }
  } else if (input.minutes) {
    if (!current.scheduledStart) {
      throw new BadRequestError(
        "La tarea no tiene hora planificada; usa 'move' con una hora concreta"
      );
    }
    newStart = new Date(current.scheduledStart);
    newStart.setMinutes(newStart.getMinutes() + input.minutes);
    newEnd =
      previousDurationMs !== null
        ? new Date(newStart.getTime() + previousDurationMs)
        : null;
  } else if (input.newStart) {
    newStart = new Date(input.newStart);
    if (previousDurationMs !== null) {
      newEnd = new Date(newStart.getTime() + previousDurationMs);
    }
  } else {
    throw new BadRequestError("Indica minutos o nueva hora de inicio");
  }

  if (newEnd && newEnd <= newStart) {
    throw new BadRequestError("El fin debe ser posterior al inicio");
  }

  const { data, error } = await db
    .from("tasks")
    .update({
      scheduled_start: newStart.toISOString(),
      scheduled_end: newEnd ? newEnd.toISOString() : null,
    })
    .eq("id", current.id)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "No se pudo reprogramar la tarea");
  }

  await logActivity(db, {
    userId,
    action: action === "move" ? "TASK_MOVED" : "TASK_POSTPONED",
    taskId: current.id,
    metadata: {
      previous_start: current.scheduledStart,
      new_start: data.scheduled_start,
    },
  });

  return rowToTask(data);
}

export function postponeTask(
  db: Db,
  userId: string,
  id: string,
  input: Extract<TaskActionsInput, { action: "postpone" }>
) {
  return reschedule(db, userId, id, input, "postpone");
}

export function moveTask(
  db: Db,
  userId: string,
  id: string,
  input: Extract<TaskActionsInput, { action: "move" }>
) {
  return reschedule(db, userId, id, input, "move");
}

export function runTaskAction(
  db: Db,
  userId: string,
  id: string,
  input: TaskActionsInput
): Promise<Task> {
  switch (input.action) {
    case "start":
      return startTask(db, userId, id);
    case "complete":
      return completeTask(db, userId, id);
    case "cancel":
      return cancelTask(db, userId, id);
    case "postpone":
      return postponeTask(db, userId, id, input);
    case "move":
      return moveTask(db, userId, id, input);
  }
}

export async function deleteTask(db: Db, userId: string, id: string): Promise<void> {
  // Borrado idempotente: si la tarea ya no existe (p. ej. eliminada por
  // cascada al borrar su padre), no es un error.
  const { data: current } = await db
    .from("tasks")
    .select("id, title")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (!current) {
    return;
  }

  const { error } = await db.from("tasks").delete().eq("id", current.id);

  if (error) {
    throw new Error(error.message);
  }

  await logActivity(db, {
    userId,
    action: "TASK_DELETED",
    metadata: { title: current.title },
  });
}
