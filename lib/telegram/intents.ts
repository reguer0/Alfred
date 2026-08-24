import { z } from "zod";

const localNaive = z
  .string()
  .regex(
    /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/,
    "Fecha esperada en formato AAAA-MM-DDTHH:MM"
  );

const title = z.string().trim().min(1).max(200);
const titleHint = z.string().trim().min(1).max(200);

const reminderMinutes = z.coerce.number().int().min(0).max(7 * 24 * 60).nullish();

export const intentSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_task"),
    title,
    scheduledStart: localNaive.nullish(),
    estimatedMinutes: z.coerce.number().int().positive().max(24 * 60).nullish(),
    reminderMinutes,
    remindAtStart: z.boolean().nullish(),
  }),
  z.object({
    action: z.literal("create_task_with_subtasks"),
    title,
    subtasks: z
      .array(
        z.object({
          title,
          scheduledStart: localNaive.nullish(),
          estimatedMinutes: z.coerce.number().int().positive().max(24 * 60).nullish(),
          reminderMinutes,
          remindAtStart: z.boolean().nullish(),
        })
      )
      .min(1)
      .max(10),
  }),
  z.object({
    action: z.literal("create_event"),
    title,
    startAt: localNaive,
    endAt: localNaive.nullish(),
    location: z.string().trim().max(500).nullish(),
    reminderMinutes,
    remindAtStart: z.boolean().nullish(),
  }),
  z.object({ action: z.literal("query_today") }),
  z.object({ action: z.literal("query_pending") }),
  z.object({ action: z.literal("query_all_tasks") }),
  z.object({ action: z.literal("query_current") }),
  z.object({ action: z.literal("replan_day") }),
  z.object({
    action: z.literal("plan_day"),
    date: localNaive.nullish(),
  }),
  z.object({ action: z.literal("complete_task"), titleHint }),
  z.object({
    action: z.literal("move_task"),
    titleHint,
    newStart: localNaive,
    newEnd: localNaive.nullish(),
  }),
  z.object({
    action: z.literal("postpone_task"),
    titleHint,
    minutes: z.coerce.number().int().positive().max(24 * 60).nullish(),
  }),
  z.object({
    action: z.literal("cancel_item"),
    titleHint,
    itemType: z.enum(["task", "event", "any"]).default("any"),
  }),
]);

export type Intent = z.infer<typeof intentSchema>;
