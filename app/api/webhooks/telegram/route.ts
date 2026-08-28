import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Db } from "@/lib/supabase/types";
import {
  handleTelegramCallback,
  handleTelegramMessage,
  type TelegramReply,
} from "@/lib/telegram/handler";
import {
  answerCallbackQuery,
  sendMessage,
  sendMessageWithKeyboard,
} from "@/lib/telegram/api";

interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number };
    from?: { id: number; first_name?: string };
    text?: string;
  };
  callback_query?: {
    id: string;
    data?: string;
    from?: { id: number; first_name?: string };
    message?: { chat: { id: number } };
  };
}

async function sendReply(
  chatId: number,
  reply: TelegramReply
): Promise<void> {
  if (typeof reply === "string") {
    await sendMessage(chatId, reply);
  } else if (reply.keyboard) {
    await sendMessageWithKeyboard(chatId, reply.text, reply.keyboard);
  } else {
    await sendMessage(chatId, reply.text);
  }
}

/**
 * Marca un update_id como procesado. La PK hace la comprobación + inserción
 * atómica: si ya está registrado (p. ej. por un reintento de Telegram o una
 * pasada concurrente) devuelve false y se omite el procesamiento.
 */
async function claimUpdate(db: Db, updateId: number): Promise<boolean> {
  const { data: existing } = await db
    .from("telegram_processed_updates")
    .select("update_id")
    .eq("update_id", updateId)
    .maybeSingle();

  if (existing) {
    return false;
  }

  const { error } = await db
    .from("telegram_processed_updates")
    .insert({ update_id: updateId });

  if (error) {
    return false;
  }

  return true;
}

/**
 * Webhook de Telegram (guia.txt §7, §12, §28).
 * mensaje → parser IA → intención JSON → validación → servicios → respuesta.
 * callback_query → botones inline (p. ej. [Aceptar] de la replanificación §23).
 * Usa el cliente admin: la petición viene de Telegram, no de una sesión web;
 * el usuario se resuelve por chat_id vinculado.
 *
 * El procesamiento (parser IA incluido) se ejecuta tras responder 200 para no
 * superar el timeout de Telegram, y cada update_id se marca como procesado
 * para que los reintentos de Telegram no dupliquen tareas/eventos (§13).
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

  // Botones inline: [Aceptar]/[Modificar] de la replanificación, etc.
  const callback = update.callback_query;
  if (
    callback?.data &&
    callback.message?.chat?.id
  ) {
    const chatId = callback.message.chat.id;
    const data = callback.data;
    const callbackId = callback.id;

    after(async () => {
      const db = createAdminClient();
      if (!(await claimUpdate(db, update.update_id))) {
        return;
      }
      try {
        await answerCallbackQuery(callbackId).catch(() => {
          // Responder el callback es cosmético; si falla seguimos.
        });
        const reply = await handleTelegramCallback(db, chatId, data);
        await sendReply(chatId, reply);
      } catch (cause) {
        console.error("telegram webhook error:", cause);
        try {
          await sendMessage(
            chatId,
            cause instanceof Error && cause.message
              ? `⚠️ ${cause.message}`
              : "Ha ocurrido un error procesando tu mensaje. Inténtalo de nuevo."
          );
        } catch {
          // Si falla el envío del error no podemos hacer nada más.
        }
      }
    });

    return Response.json({ ok: true });
  }

  const text = update.message?.text?.trim();
  const chatId = update.message?.chat?.id;

  if (!text || !chatId) {
    return Response.json({ ok: true });
  }

  after(async () => {
    const db = createAdminClient();
    if (!(await claimUpdate(db, update.update_id))) {
      return;
    }
    try {
      const reply = await handleTelegramMessage(db, chatId, text);
      await sendReply(chatId, reply);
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
