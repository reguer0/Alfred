import type { EventRow } from "@/lib/types/database";
import type { Event } from "@/lib/types";

export function rowToEvent(row: EventRow): Event {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description,
    startAt: row.start_at,
    endAt: row.end_at,
    location: row.location,
    status: row.status,
    reminderMinutes: row.reminder_minutes,
    createdAt: row.created_at,
  };
}
