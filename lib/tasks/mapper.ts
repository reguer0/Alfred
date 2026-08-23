import type { TaskRow } from "@/lib/types/database";
import type { Task } from "@/lib/types";

export function rowToTask(row: TaskRow): Task {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description,
    status: row.status,
    kind: row.kind,
    estimatedMinutes: row.estimated_minutes,
    scheduledStart: row.scheduled_start,
    scheduledEnd: row.scheduled_end,
    deadline: row.deadline,
    priority: row.priority,
    recurrence: (row.recurrence as Task["recurrence"]) ?? null,
    sourceTemplateId: row.source_template_id,
    createdAt: row.created_at,
    completedAt: row.completed_at,
    cancelledAt: row.cancelled_at,
  };
}
