interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    from?: { id: number; first_name?: string };
    text?: string;
  };
}

/**
 * Webhook de Telegram (guia.txt §12).
 * Flujo previsto: mensaje → IA parser → JSON estructurado → validación
 * → Supabase → Trigger.dev. La implementación llega en el MVP 1.
 */
export async function POST(request: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (
    secret &&
    request.headers.get("x-telegram-bot-api-secret-token") !== secret
  ) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }

  if (!update.message?.text) {
    return Response.json({ ok: true });
  }

  // TODO (MVP 1): identificar al usuario por chat de Telegram, interpretar la
  // intención con el parser de IA y ejecutarla contra Supabase.
  console.log("Telegram update recibido:", update.update_id);

  return Response.json({ ok: true });
}
