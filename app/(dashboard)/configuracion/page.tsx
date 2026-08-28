import type { Metadata } from "next";

import { SettingsForm } from "@/components/settings/settings-form";
import { TelegramLinkCard } from "@/components/settings/telegram-link-card";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/settings/service";
import { getMe } from "@/lib/telegram/api";

export const metadata: Metadata = {
  title: "Configuración",
};

export default async function ConfiguracionPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const settings = await getSettings(supabase, user.id);

  let botUsername = "alfred_bot";
  try {
    botUsername = (await getMe()).username;
  } catch {
    // Token sin configurar: mostramos un placeholder.
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div>
        <h1 className="font-heading page-header text-2xl font-semibold tracking-wide">Configuración</h1>
        <p className="text-sm text-muted-foreground">
          Zona horaria, Daily Briefing, Evening Review y Telegram.
        </p>
      </div>

      <SettingsForm initial={settings} />
      <TelegramLinkCard botUsername={botUsername} linkedChatId={settings.telegramChatId} />
    </div>
  );
}
