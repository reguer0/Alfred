import { schedules } from "@trigger.dev/sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import { materializeRecurrences } from "@/lib/tasks/recurrence";

/**
 * Materialización de recurrencias: cada 30 minutos genera las instancias
 * futuras (ventana de 7 días) de las tareas con repetición, aunque no se
 * complete la instancia actual. Es idempotente, así que solaparse con la
 * generación al completar no duplica nada.
 */
export const recurringMaterializer = schedules.task({
  id: "recurring-materializer",
  cron: "*/30 * * * *",
  run: async () => {
    return { created: await materializeRecurrences(createAdminClient()) };
  },
});