import type { Db } from "@/lib/supabase/types";
import { BadRequestError, NotFoundError } from "@/lib/http/errors";
import { logActivity } from "@/lib/activity/service";
import { cancelPendingNotifications, resetScheduleNotifications } from "@/lib/notifications/service";
import { rowToTask } from "@/lib/tasks/mapper";
import {
  taskIdSchema,
  type CreateTaskInput,
  type TaskActionsInput,
  type TaskListQuery,
  type UpdateTaskInput,
} from "@/lib/tasks/schema";
import { ACTIVE_TASK_STATUSES, type Task, type TaskRecurrence } from "@/lib/types";
import { toIsoOrNull } from "@/lib/utils/date";
import type { Database } from "@/lib/types/database";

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
    query = query.gte("scheduled_start", new Date(filters.from).toISOString());
  }
  if (filters.to) {
    query = query.lte("scheduled_start", new Date(filters.to).toISOString());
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
  if (input.status === "IN_PROGRESS") {
    await ensureSingleInProgress(db, userId);
  }


  const { data, error } = await db
    .from("tasks")
    .insert({
      user_id: userId,
      title: input.title,
      description: input.description ?? null,
      status: input.status,
      kind: input.kind ?? "task",
      estimated_minutes: input.estimatedMinutes ?? null,
      scheduled_start: toDate(input.scheduledStart),
      scheduled_end: toDate(input.scheduledEnd),
      deadline: toDate(input.deadline),
      priority: input.priority,
      recurrence: input.recurrence ?? null,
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
  if (patch.status === "IN_PROGRESS" && current.status !== "IN_PROGRESS") {
    await ensureSingleInProgress(db, userId, current.id);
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

  await cancelPendingNotifications(db, { taskId: current.id });
  await logActivity(db, { userId, action: "TASK_COMPLETED", taskId: current.id });

  const completed = rowToTask(data);
  const { recurrence, scheduledStart, sourceTemplateId } = completed;
  // Las ocurrencias generadas por una plantilla las repone el
  // materializador: no se clonan también al completar (duplicaría días).
  if (recurrence && scheduledStart && !sourceTemplateId) {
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

async function createNextRecurrence(
  db: Db,
  userId: string,
  completed: Task & { scheduledStart: string; recurrence: TaskRecurrence }
): Promise<void> {
  const start = new Date(completed.scheduledStart);
  let nextStart = start;
  do {
    nextStart = advanceOccurrence(nextStart, completed.recurrence);
  } while (nextStart.getTime() <= Date.now());

  const durationMs =
    completed.scheduledEnd !== null
      ? new Date(completed.scheduledEnd).getTime() - start.getTime()
      : null;

  const { data, error } = await db
    .from("tasks")
    .insert({
      user_id: userId,
      title: completed.title,
      description: completed.description,
      status: "PENDING",
      estimated_minutes: completed.estimatedMinutes,
      scheduled_start: nextStart.toISOString(),
      scheduled_end:
        durationMs !== null
          ? new Date(nextStart.getTime() + durationMs).toISOString()
          : null,
      priority: completed.priority,
      recurrence: completed.recurrence,
    })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "No se pudo generar la siguiente repetición");
  }

  await logActivity(db, {
    userId,
    action: "TASK_CREATED",
    taskId: data.id,
    metadata: { recurrenceOf: completed.id },
  });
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

  await cancelPendingNotifications(db, { taskId: current.id });
  await logActivity(db, { userId, action: "TASK_CANCELLED", taskId: current.id });

  return rowToTask(data);
}

/**
 * Invariante: solo puede haber UNA tarea en progreso. Al empezar (o crear
 * ya en marcha) una, las demás vuelven a PENDING y las que esperaban
 * verificación de finalización se dan por completadas.
 */
async function ensureSingleInProgress(
  db: Db,
  userId: string,
  keepTaskId?: string
): Promise<void> {
  let query = db
    .from("tasks")
    .update({ status: "PENDING" })
    .eq("user_id", userId)
    .eq("status", "IN_PROGRESS");

  if (keepTaskId) {
    query = query.neq("id", keepTaskId);
  }

  const { error } = await query;
  if (error) {
    throw new Error(error.message);
  }

  // Verificaciones sin responder: al arrancar algo nuevo se asume que el
  // usuario pasó de ellas; quedan completadas con su hora prevista.
  let verifyQuery = db
    .from("tasks")
    .update({ status: "COMPLETED", completed_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("status", "AWAITING_VERIFICATION");

  if (keepTaskId) {
    verifyQuery = verifyQuery.neq("id", keepTaskId);
  }

  const { error: verifyError } = await verifyQuery;
  if (verifyError) {
    throw new Error(verifyError.message);
  }
}

export async function startTask(db: Db, userId: string, id: string): Promise<Task> {
  const current = await getTask(db, userId, id);

  if (current.status !== "PENDING") {
    throw new BadRequestError("Solo se pueden iniciar tareas pendientes");
  }

  await ensureSingleInProgress(db, userId, current.id);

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

  await cancelPendingNotifications(db, { taskId: current.id });
  await resetScheduleNotifications(db, current.id);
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

/**
 * Empuja en cascada todas las tareas activas planificadas desde un instante
 * dado: start/end += delta. Devuelve cuántas se movieron. Se usa cuando el
 * usuario acepta "retrasa las siguientes" para encajar una tarea nueva.
 */
export async function shiftScheduledTasksFrom(
  db: Db,
  userId: string,
  fromMs: number,
  deltaMinutes: number,
  excludeTaskId?: string
): Promise<number> {
  const fromIso = new Date(fromMs).toISOString();
  const { data, error } = await db
    .from("tasks")
    .select("id,scheduled_start,scheduled_end")
    .eq("user_id", userId)
    .in("status", ["PENDING", "IN_PROGRESS"])
    .gte("scheduled_start", fromIso);

  if (error) {
    throw new Error(error.message);
  }

  const deltaMs = Math.round(deltaMinutes) * 60_000;
  let moved = 0;

  for (const row of data ?? []) {
    if (!row.scheduled_start || row.id === excludeTaskId) continue;
    const nextStart = new Date(Date.parse(row.scheduled_start) + deltaMs).toISOString();
    const nextEnd = row.scheduled_end
      ? new Date(Date.parse(row.scheduled_end) + deltaMs).toISOString()
      : null;
    const { error: updateError } = await db
      .from("tasks")
      .update({ scheduled_start: nextStart, scheduled_end: nextEnd })
      .eq("id", row.id);
    if (updateError) {
      throw new Error(updateError.message);
    }
    moved += 1;
  }

  return moved;
}

export async function deleteTask(db: Db, userId: string, id: string): Promise<void> {
  const current = await getTask(db, userId, id);

  const { error } = await db.from("tasks").delete().eq("id", current.id);

  if (error) {
    throw new Error(error.message);
  }

  await cancelPendingNotifications(db, { taskId: current.id });
  await logActivity(db, {
    userId,
    action: "TASK_DELETED",
    metadata: { title: current.title },
  });
}
