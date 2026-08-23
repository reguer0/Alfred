import { z } from "zod";

/** Ranura que devuelve la IA para "organízame mañana" (§29). */
export const planSlotSchema = z.object({
  taskId: z.uuid(),
  start: z.string().regex(/^\d{2}:\d{2}$/, "Hora esperada en formato HH:MM"),
  durationMinutes: z.coerce.number().int().positive().max(600).nullish(),
});

export const planResponseSchema = z.object({
  slots: z.array(planSlotSchema).max(50),
});

export type PlanSlot = z.infer<typeof planSlotSchema>;

export interface PlanCandidate {
  id: string;
  title: string;
  estimatedMinutes: number | null;
  deadline: string | null;
}

export interface PlanEventBlock {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
}
