import type { Db } from "@/lib/supabase/types";
import { BadRequestError, NotFoundError } from "@/lib/http/errors";
import { logActivity } from "@/lib/activity/service";
import { rowToEvent } from "@/lib/events/mapper";
import {
  eventIdSchema,
  type CreateEventInput,
  type EventListQuery,
  type UpdateEventInput,
} from "@/lib/events/schema";
import type { Event } from "@/lib/types";
import { toIsoOrNull as toDate } from "@/lib/utils/date";
import type { Database } from "@/lib/types/database";

export async function listEvents(
  db: Db,
  userId: string,
  filters: EventListQuery = {}
): Promise<Event[]> {
  let query = db
    .from("events")
    .select("*")
    .order("start_at", { ascending: true })
    .neq("status", "CANCELLED");

  // Solapamiento con la ventana [from, to): el evento cruza el límite si
  // su fin cae después de `from` o su inicio antes de `to`.
  if (filters.from) {
    query = query.gt("end_at", new Date(filters.from).toISOString());
  }
  if (filters.to) {
    query = query.lt("start_at", new Date(filters.to).toISOString());
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(error.message);
  }

  return data.map(rowToEvent);
}

export async function getEvent(db: Db, userId: string, id: string): Promise<Event> {
  const parsedId = eventIdSchema.parse(id);

  const { data, error } = await db
    .from("events")
    .select("*")
    .eq("id", parsedId)
    .eq("user_id", userId)
    .single();

  if (error || !data) {
    throw new NotFoundError("Evento no encontrado");
  }

  return rowToEvent(data);
}

export async function createEvent(
  db: Db,
  userId: string,
  input: CreateEventInput
): Promise<Event> {
  const { data, error } = await db
    .from("events")
    .insert({
      user_id: userId,
      title: input.title,
      description: input.description ?? null,
      start_at: toDate(input.startAt)!,
      end_at: toDate(input.endAt)!,
      location: input.location ?? null,
      reminder_minutes: input.reminderMinutes ?? null,
      remind_at_start: input.remindAtStart ?? true,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "No se pudo crear el evento");
  }

  await logActivity(db, { userId, action: "EVENT_CREATED", eventId: data.id });

  return rowToEvent(data);
}

export async function updateEvent(
  db: Db,
  userId: string,
  id: string,
  patch: UpdateEventInput
): Promise<Event> {
  const current = await getEvent(db, userId, id);
  const parsedId = eventIdSchema.parse(id);

  const updates: Database["public"]["Tables"]["events"]["Update"] = {};
  if (patch.title !== undefined) updates.title = patch.title;
  if (patch.description !== undefined)
    updates.description = patch.description ?? null;
  if (patch.startAt !== undefined)
    updates.start_at = new Date(patch.startAt).toISOString();
  if (patch.endAt !== undefined)
    updates.end_at = new Date(patch.endAt).toISOString();
  if (patch.location !== undefined) updates.location = patch.location ?? null;
  if (patch.reminderMinutes !== undefined)
    updates.reminder_minutes = patch.reminderMinutes ?? null;
  if (patch.remindAtStart !== undefined)
    updates.remind_at_start = patch.remindAtStart ?? true;

  // Igual que en tareas: un PATCH que toca solo un lado de la franja puede
  // romper end > start; se valida contra el valor resultante.
  const effectiveStart =
    updates.start_at !== undefined ? updates.start_at : current.startAt;
  const effectiveEnd =
    updates.end_at !== undefined ? updates.end_at : current.endAt;
  if (new Date(effectiveEnd) <= new Date(effectiveStart)) {
    throw new BadRequestError("El fin debe ser posterior al inicio");
  }

  const { data, error } = await db
    .from("events")
    .update(updates)
    .eq("id", parsedId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "No se pudo actualizar el evento");
  }

  await logActivity(db, {
    userId,
    action: "EVENT_UPDATED",
    eventId: current.id,
    metadata: { fields: Object.keys(updates) },
  });

  return rowToEvent(data);
}

export async function cancelEvent(db: Db, userId: string, id: string): Promise<Event> {
  const current = await getEvent(db, userId, id);

  if (current.status === "CANCELLED") {
    throw new BadRequestError("El evento ya está cancelado");
  }

  const { data, error } = await db
    .from("events")
    .update({ status: "CANCELLED" })
    .eq("id", current.id)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "No se pudo cancelar el evento");
  }

  await logActivity(db, { userId, action: "EVENT_CANCELLED", eventId: current.id });

  return rowToEvent(data);
}

export async function deleteEvent(db: Db, userId: string, id: string): Promise<void> {
  const current = await getEvent(db, userId, id);

  const { error } = await db.from("events").delete().eq("id", current.id);

  if (error) {
    throw new Error(error.message);
  }
}
