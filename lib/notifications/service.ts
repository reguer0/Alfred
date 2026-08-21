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
