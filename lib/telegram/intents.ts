import { z } from "zod";
import { TASK_KINDS, TASK_PRIORITIES, TASK_RECURRENCES, TASK_STATUSES } from "@/lib/types";

const localNaive = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/,
    "Fecha esperada en formato AAAA-MM-DD o AAAA-MM-DDTHH:MM"
  );

const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha esperada en formato AAAA-MM-DD");

const title = z.string().trim().min(1).max(200);
const titleHint = z.string().trim().min(1).max(200);

const minutes = z.coerce.number().int().positive().max(24 * 60);
const priority = z.enum(TASK_PRIORITIES);
const recurrence = z.enum(TASK_RECURRENCES);
const status = z.enum(TASK_STATUSES);
const itemType = z.enum(["task", "event"]).default("task");

export const intentSchema = z.discriminatedUnion("action", [
  // ── Crear ────────────────────────────────────────────────────────────────
  z.object({
    action: z.literal("create_task"),
    title,
    description: z.string().trim().min(1).max(2000).nullish(),
    kind: z.enum(TASK_KINDS).nullish(),
    scheduledStart: localNaive.nullish(),
    recurrenceDays: z
      .array(z.coerce.number().int().min(1).max(31))
      .min(1)
      .max(7)
      .nullish(),
    estimatedMinutes: minutes.nullish(),
    deadline: localNaive.nullish(),
    priority: priority.nullish(),
    recurrence: recurrence.nullish(),
    startNow: z.boolean().nullish(),
    forceCreate: z.boolean().nullish(),
  }),
  z.object({
    action: z.literal("create_event"),
    title,
    startAt: localNaive,
    endAt: localNaive.nullish(),
    location: z.string().trim().max(500).nullish(),
    reminderMinutes: z.coerce.number().int().min(0).max(10080).nullish(),
  }),

  // ── Borrar ───────────────────────────────────────────────────────────────
  z.object({
    action: z.literal("delete_task"),
    titleHint: titleHint.nullish(),
    itemType,
  }),

  // ── Modificar (cualquier campo de una tarea existente) ──────────────────
  z
    .object({
      action: z.literal("update_task"),
      titleHint: titleHint.nullish(),
      itemType,
      newTitle: title.nullish(),
      status: status.nullish(),
      priority: priority.nullish(),
      estimatedMinutes: minutes.nullish(),
      scheduledStart: localNaive.nullish(),
      scheduledEnd: localNaive.nullish(),
      deadline: localNaive.nullish(),
    })
    .refine(
      (intent) =>
        intent.newTitle !== undefined ||
        intent.status !== undefined ||
        intent.priority !== undefined ||
        intent.estimatedMinutes !== undefined ||
        intent.scheduledStart !== undefined ||
        intent.scheduledEnd !== undefined ||
        intent.deadline !== undefined,
      { message: "Indica al menos un campo a modificar" }
    ),

  // ── Aplazar / reprogramar ───────────────────────────────────────────────
  z.object({
    action: z.literal("postpone_task"),
    titleHint: titleHint.nullish(),
    newStart: localNaive,
  }),
  // Ampliar la tarea en marcha X minutos ("5 min más de descanso").
  z.object({
    action: z.literal("extend_task"),
    titleHint: titleHint.nullish(),
    minutes,
  }),
  z.object({ action: z.literal("reorganize_afternoon") }),

  // ── Consultas ────────────────────────────────────────────────────────────
  z.object({
    action: z.literal("query_tasks"),
    day: localDate.nullish(),
  }),
  z.object({ action: z.literal("query_priorities") }),
  z.object({ action: z.literal("query_task"), titleHint: titleHint.nullish() }),
  z.object({ action: z.literal("query_routines") }),

  // ── Fallback ─────────────────────────────────────────────────────────────
  z.object({ action: z.literal("unknown") }),
]);

export type Intent = z.infer<typeof intentSchema>;

/** La IA puede responder una intención única o varias encadenadas ("...y..."). */
export const intentsResponseSchema = z.union([
  intentSchema,
  z.array(intentSchema).min(1).max(3),
]);

export function normalizeIntents(response: unknown): Intent[] {
  const parsed = intentsResponseSchema.parse(response);
  return Array.isArray(parsed) ? parsed : [parsed];
}
