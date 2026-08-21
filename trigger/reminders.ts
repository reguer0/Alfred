import { schedules } from "@trigger.dev/sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchDueNotifications } from "@/lib/notifications/dispatch";

/**
 * Recordatorios (§22) y detección de retrasos (§19, §23): escaneo por
 * minuto de tareas/eventos con aviso pendiente (antes de empezar,
 * tiempo restante, deadline, retraso). El estado se deriva de la base
 * de datos en cada pasada, así que mover/posponer no requiere recalcular
 * nada (§17).
 */
export const remindersScan = schedules.task({
  id: "reminders-scan",
  cron: "*/1 * * * *",
  run: async () => {
    return { sent: await dispatchDueNotifications(createAdminClient()) };
  },
});
