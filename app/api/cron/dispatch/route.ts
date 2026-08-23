import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { dispatchDueNotifications } from "@/lib/notifications/dispatch";

/**
 * Disparador del cron de notificaciones para entornos sin Trigger.dev
 * (desarrollo local): telegram-dev.mjs lo llama periódicamente.
 * Protegido por cabecera x-cron-secret (CRON_SECRET o, por defecto,
 * TELEGRAM_WEBHOOK_SECRET).
 */
export async function POST(request: Request) {
  const expected =
    process.env.CRON_SECRET || process.env.TELEGRAM_WEBHOOK_SECRET;
  const provided = request.headers.get("x-cron-secret");

  if (!expected || provided !== expected) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const sent = await dispatchDueNotifications(createAdminClient());
    return NextResponse.json({ sent });
  } catch (cause) {
    console.error("dispatch cron error:", cause);
    return NextResponse.json({ error: "dispatch failed" }, { status: 500 });
  }
}
