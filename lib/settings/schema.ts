import { z } from "zod";

const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "La hora debe tener formato HH:MM");

function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z
  .string()
  .min(1, "La zona horaria es obligatoria")
  .refine(isValidTimezone, "Zona horaria no válida");

export const updateSettingsSchema = z.object({
  timezone: timezoneSchema.optional(),
  dailyBriefingEnabled: z.boolean().optional(),
  dailyBriefingTime: timeSchema.optional(),
  eveningReviewEnabled: z.boolean().optional(),
  eveningReviewTime: timeSchema.optional(),
});

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
