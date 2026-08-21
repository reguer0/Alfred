import { z } from "zod";

const isoDateTime = z.coerce.date();

export const createEventSchema = z
  .object({
    title: z.string().trim().min(1, "El título es obligatorio").max(200),
    description: z.string().trim().max(2000).nullish(),
    startAt: isoDateTime,
    endAt: isoDateTime,
    location: z.string().trim().max(500).nullish(),
    reminderMinutes: z.coerce.number().int().min(0).max(7 * 24 * 60).nullish(),
  })
  .refine(({ startAt, endAt }) => endAt > startAt, {
    error: "El fin debe ser posterior al inicio",
    path: ["endAt"],
  });

export const updateEventSchema = createEventSchema.partial();

export const eventIdSchema = z.uuid("Id de evento no válido");

export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
