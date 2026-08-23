import type { Db } from "@/lib/supabase/types";

export async function cancelPendingNotifications(
  db: Db,
  target: { taskId?: string; eventId?: string }
): Promise<void> {
  let query = db
    .from("notifications")
    .update({ status: "CANCELLED" })
    .eq("status", "SCHEDULED");

  if (target.taskId) {
    query = query.eq("task_id", target.taskId);
  }
  if (target.eventId) {
    query = query.eq("event_id", target.eventId);
  }

  const { error } = await query;

  if (error) {
    console.error("No se pudieron cancelar las notificaciones:", error.message);
  }
}

/**
 * Al reprogramar una tarea, sus avisos anteriores (aunque ya se hayan
 * ENVIADO) dejan de ser válidos: sin esto, el dedupe de dispatch los
 * bloquearía y la tarea reprogramada no volvería a avisar.
 */
export async function resetScheduleNotifications(
  db: Db,
  taskId: string
): Promise<void> {
  const { error } = await db
    .from("notifications")
    .update({ status: "CANCELLED" })
    .eq("task_id", taskId)
    .in("type", ["BEFORE_START", "TIME_REMAINING", "OVERDUE"])
    .in("status", ["SCHEDULED", "SENT"]);

  if (error) {
    console.error("No se pudieron resetear las notificaciones:", error.message);
  }
}
