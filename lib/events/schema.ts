import { z } from "zod";

const isoDateTime = z.coerce.date();

const eventBaseSchema = z.object({
  title: z.string().trim().min(1, "El título es obligatorio").max(200),
  description: z.string().trim().max(2000).nullish(),
  startAt: isoDateTime,
  endAt: isoDateTime,
  location: z.string().trim().max(500).nullish(),
  reminderMinutes: z.coerce.number().int().min(0).max(7 * 24 * 60).nullish(),
  remindAtStart: z.boolean().nullish(),
});

export const createEventSchema = eventBaseSchema.refine(
  ({ startAt, endAt }) => endAt > startAt,
  { error: "El fin debe ser posterior al inicio", path: ["endAt"] }
);

export const updateEventSchema = eventBaseSchema.partial().refine(
  ({ startAt, endAt }) => !startAt || !endAt || endAt > startAt,
  { error: "El fin debe ser posterior al inicio", path: ["endAt"] }
);

export const eventIdSchema = z.uuid("Id de evento no válido");

export const eventListQuerySchema = z.object({
  from: isoDateTime.optional(),
  to: isoDateTime.optional(),
});

export const eventActionsSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel") }),
]);

export type EventListQuery = z.infer<typeof eventListQuerySchema>;

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
