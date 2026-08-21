import { schedules } from "@trigger.dev/sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchScheduledReports } from "@/lib/notifications/reports";

/**
 * Daily Briefing (§20) y Evening Review (§21): cada minuto comprueba si
 * toca enviar el informe a algún usuario según su configuración y zona
 * horaria, con dedupe diario vía la tabla notifications.
 */
export const scheduledReports = schedules.task({
  id: "scheduled-reports",
  cron: "*/1 * * * *",
  run: async () => {
    return dispatchScheduledReports(createAdminClient());
  },
});
