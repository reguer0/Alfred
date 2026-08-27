import type { TaskRow } from "@/lib/types/database";
import type { Task } from "@/lib/types";

export function rowToTask(row: TaskRow): Task {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description,
    status: row.status,
    estimatedMinutes: row.estimated_minutes,
    scheduledStart: row.scheduled_start,
    scheduledEnd: row.scheduled_end,
    deadline: row.deadline,
    priority: row.priority,
    recurrence: (row.recurrence as Task["recurrence"]) ?? null,
    parentTaskId: row.parent_task_id,
    seriesId: row.series_id,
    reminderMinutes: row.reminder_minutes,
    remindAtStart: row.remind_at_start,
    createdAt: row.created_at,
    completedAt: row.completed_at,
    cancelledAt: row.cancelled_at,
  };
}
