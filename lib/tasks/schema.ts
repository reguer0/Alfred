import { z } from "zod";
import { TASK_PRIORITIES } from "@/lib/types";

const isoDateTime = z.coerce.date();

export const createTaskSchema = z
  .object({
    title: z.string().trim().min(1, "El título es obligatorio").max(200),
    description: z.string().trim().max(2000).nullish(),
    status: z.enum(["PENDING", "IN_PROGRESS"]).default("PENDING"),
    estimatedMinutes: z.coerce.number().int().positive("Debe ser mayor que 0").max(24 * 60).nullish(),
    scheduledStart: isoDateTime.nullish(),
    scheduledEnd: isoDateTime.nullish(),
    deadline: isoDateTime.nullish(),
    priority: z.enum(TASK_PRIORITIES).default("MEDIUM"),
  })
  .refine(
    ({ scheduledStart, scheduledEnd }) =>
      !scheduledStart || !scheduledEnd || scheduledEnd > scheduledStart,
    { error: "El fin debe ser posterior al inicio", path: ["scheduledEnd"] }
  );

export const updateTaskSchema = createTaskSchema.partial();

export const postponeTaskSchema = z.object({
  minutes: z.coerce.number().int().positive().optional(),
  newStart: isoDateTime.optional(),
});

export const taskIdSchema = z.uuid("Id de tarea no válido");

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
