import { z } from "zod";
import { TASK_PRIORITIES, TASK_RECURRENCES, TASK_STATUSES } from "@/lib/types";

const isoDateTime = z.coerce.date();

const dateRangeRefinement = {
  refine: ({ scheduledStart, scheduledEnd }: { scheduledStart?: Date | null; scheduledEnd?: Date | null }) =>
    !scheduledStart || !scheduledEnd || scheduledEnd > scheduledStart,
  error: "El fin debe ser posterior al inicio",
  path: ["scheduledEnd"],
};

const taskBaseSchema = z.object({
  title: z.string().trim().min(1, "El título es obligatorio").max(200),
  description: z.string().trim().max(2000).nullish(),
  status: z.enum(["PENDING", "IN_PROGRESS"]).default("PENDING"),
  estimatedMinutes: z.coerce.number().int().positive("Debe ser mayor que 0").max(24 * 60).nullish(),
  scheduledStart: isoDateTime.nullish(),
  scheduledEnd: isoDateTime.nullish(),
  deadline: isoDateTime.nullish(),
  priority: z.enum(TASK_PRIORITIES).default("MEDIUM"),
  recurrence: z.enum(TASK_RECURRENCES).nullish(),
});

// Preferencias de aviso compartidas por creación y edición: minutos antes
// del inicio y si avisar al llegar la hora (por defecto sí, lo aplica la BBDD).
export const reminderPrefsSchema = {
  reminderMinutes: z.coerce.number().int().min(0).max(7 * 24 * 60).nullish(),
  remindAtStart: z.boolean().nullish(),
};

export const createTaskSchema = taskBaseSchema
  .extend({
    parentTaskId: z.uuid("Id de tarea padre no válido").nullish(),
    ...reminderPrefsSchema,
  })
  .refine(
    dateRangeRefinement.refine,
    { error: dateRangeRefinement.error, path: dateRangeRefinement.path }
  );

export const updateTaskSchema = taskBaseSchema
  .extend(reminderPrefsSchema)
  .partial()
  .refine(
    dateRangeRefinement.refine,
    { error: dateRangeRefinement.error, path: dateRangeRefinement.path }
  );

export const taskIdSchema = z.uuid("Id de tarea no válido");

export const taskListQuerySchema = z.object({
  status: z.enum(TASK_STATUSES).optional(),
  overdue: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  from: isoDateTime.optional(),
  to: isoDateTime.optional(),
});

export const taskActionsSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("complete") }),
  z.object({ action: z.literal("cancel") }),
  z.object({
    action: z.literal("postpone"),
    minutes: z.coerce.number().int().positive().optional(),
    newStart: isoDateTime.optional(),
  }),
  z.object({
    action: z.literal("move"),
    newStart: isoDateTime,
    newEnd: isoDateTime.optional(),
  }),
]);

export type TaskListQuery = z.infer<typeof taskListQuerySchema>;
export type TaskActionsInput = z.infer<typeof taskActionsSchema>;

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
