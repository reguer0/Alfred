import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { handleTelegramMessage } from "@/lib/telegram/handler";
import { sendMessage } from "@/lib/telegram/api";

interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number };
    from?: { id: number; first_name?: string };
    text?: string;
  };
}

/**
 * Webhook de Telegram (guia.txt §7, §12, §28).
 * mensaje → parser IA → intención JSON → validación → servicios → respuesta.
 * Usa el cliente admin: la petición viene de Telegram, no de una sesión web;
 * el usuario se resuelve por chat_id vinculado.
 *
 * El procesamiento (parser IA incluido) se ejecuta tras responder 200 para no
 * superar el timeout de Telegram y evitar reintentos duplicados.
 */
export async function POST(request: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || request.headers.get("x-telegram-bot-api-secret-token") !== secret) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }

  const text = update.message?.text?.trim();
  const chatId = update.message?.chat?.id;

  if (!text || !chatId) {
    return Response.json({ ok: true });
  }

  after(async () => {
    try {
      const db = createAdminClient();
      const reply = await handleTelegramMessage(db, chatId, text);
      await sendMessage(chatId, reply);
    } catch (cause) {
      console.error("telegram webhook error:", cause);
      try {
        await sendMessage(
          chatId,
          "Ha ocurrido un error procesando tu mensaje. Inténtalo de nuevo."
        );
      } catch {
        // Si falla el envío del error no podemos hacer nada más.
      }
    }
  });

  return Response.json({ ok: true });
}
