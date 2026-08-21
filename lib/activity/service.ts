import type { Db } from "@/lib/supabase/types";
import type { ActivityAction } from "@/lib/types";
import type { Database } from "@/lib/types/database";

type ActivityMetadata = Database["public"]["Tables"]["activity_log"]["Insert"]["metadata"];

interface ActivityEntry {
  userId: string;
  action: ActivityAction;
  taskId?: string;
  eventId?: string;
  metadata?: Record<string, unknown>;
}

export async function logActivity(db: Db, entry: ActivityEntry): Promise<void> {
  const metadata = (entry.metadata ?? null) as ActivityMetadata;

  const { error } = await db.from("activity_log").insert({
    user_id: entry.userId,
    action: entry.action,
    task_id: entry.taskId ?? null,
    event_id: entry.eventId ?? null,
    metadata,
  });

  if (error) {
    console.error("No se pudo registrar la actividad:", error.message);
  }
}
