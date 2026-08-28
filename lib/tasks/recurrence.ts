import type { Db } from "@/lib/supabase/types";
import {
  advanceOccurrence,
  insertOccurrence,
  occurrenceDates,
  type RecurrenceSeed,
} from "@/lib/tasks/service";
import {
  ACTIVE_TASK_STATUSES,
  type TaskRecurrence,
} from "@/lib/types";

/** Ventana hacia adelante que materializa el escaneo (7 días). */
export const RECURRENCE_HORIZON_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Instancias de una serie que caen en [from, to], sin incluir el ancla.
 * Se avanza desde `anchorStart` con el intervalo fijado por `recurrence`.
 */
export function occurrencesBetween(
  anchorStart: Date,
  recurrence: TaskRecurrence,
  from: Date,
  to: Date
): Date[] {
  const dates: Date[] = [];
  let candidate = anchorStart;
  let guard = 0;

  while (guard < 10_000) {
    guard += 1;
    candidate = advanceOccurrence(candidate, recurrence);
    if (candidate.getTime() > to.getTime()) break;
    if (candidate.getTime() >= from.getTime()) {
      dates.push(candidate);
    }
  }

  return dates;
}

interface AnchorRow {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  estimated_minutes: number | null;
  scheduled_start: string;
  scheduled_end: string | null;
  deadline: string | null;
  priority: RecurrenceSeed["priority"];
  recurrence: TaskRecurrence;
  parent_task_id: string | null;
  reminder_minutes: number | null;
  remind_at_start: boolean;
}

/**
 * Genera las instancias futuras (ventana de 7 días) de todas las tareas
 * recurrentes, aunque la instancia actual no se haya completado. Es
 * idempotente: salta fechas ya materializadas en la serie.
 */
export async function materializeRecurrences(
  db: Db,
  now: Date = new Date()
): Promise<number> {
  const { data, error } = await db
    .from("tasks")
    .select(
      "id, user_id, title, description, estimated_minutes, scheduled_start, scheduled_end, deadline, priority, recurrence, parent_task_id, reminder_minutes, remind_at_start"
    )
    .is("series_id", null)
    .not("recurrence", "is", null)
    .not("scheduled_start", "is", null)
    .in("status", [...ACTIVE_TASK_STATUSES]);

  if (error) {
    throw new Error(error.message);
  }

  const to = new Date(now.getTime() + RECURRENCE_HORIZON_MS);
  let created = 0;

  for (const anchor of data as AnchorRow[]) {
    const seed: RecurrenceSeed = {
      id: anchor.id,
      userId: anchor.user_id,
      title: anchor.title,
      description: anchor.description,
      estimatedMinutes: anchor.estimated_minutes,
      scheduledStart: anchor.scheduled_start,
      scheduledEnd: anchor.scheduled_end,
      deadline: anchor.deadline,
      priority: anchor.priority,
      recurrence: anchor.recurrence,
      parentTaskId: anchor.parent_task_id,
      reminderMinutes: anchor.reminder_minutes,
      remindAtStart: anchor.remind_at_start,
      seriesId: null,
    };

    const existing = await occurrenceDates(db, anchor.id);
    for (const date of occurrencesBetween(new Date(seed.scheduledStart), seed.recurrence, now, to)) {
      const iso = date.toISOString();
      if (existing.has(iso)) continue;

      await insertOccurrence(db, seed, date, anchor.id);
      existing.add(iso);
      created += 1;
    }
  }

  return created;
}