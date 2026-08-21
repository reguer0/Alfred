import type { Metadata } from "next";

import { SettingsForm } from "@/components/settings/settings-form";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/settings/service";

export const metadata: Metadata = {
  title: "Configuración",
};

export default async function ConfiguracionPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const settings = await getSettings(supabase, user.id);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Configuración</h1>
        <p className="text-sm text-muted-foreground">
          Zona horaria, Daily Briefing y Evening Review.
        </p>
      </div>

      <SettingsForm initial={settings} />
    </div>
  );
}
