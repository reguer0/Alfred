import { sendMessage } from "@/lib/telegram/api";
import { getSettings } from "@/lib/settings/service";
import { formatTimeIn } from "@/lib/utils/date";
import type { Db } from "@/lib/supabase/types";
import type { Task } from "@/lib/types";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function describeDay(iso: string, timezone: string): string {
  const formatted = new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: timezone,
  }).format(new Date(iso));
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

/**
 * Avisa por Telegram cuando una tarea se mueve en el calendario (arrastrar
 * y soltar), para estar siempre al día incluso fuera de la app. Si el usuario
 * no tiene Telegram vinculado, no hace nada.
 */
export async function notifyTaskMoved(
  db: Db,
  userId: string,
  task: Task
): Promise<void> {
  try {
    const settings = await getSettings(db, userId);
    if (!settings.telegramChatId || !task.scheduledStart) {
      return;
    }

    const time = formatTimeIn(task.scheduledStart, settings.timezone);
    const end = task.scheduledEnd ? formatTimeIn(task.scheduledEnd, settings.timezone) : null;
    const range = end ? `${time} → ${end}` : time;

    await sendMessage(
      settings.telegramChatId,
      `🗓️ Movida en tu calendario: <b>${escapeHtml(task.title)}</b> para ${describeDay(task.scheduledStart, settings.timezone)} a las ${range}.`
    );
  } catch (cause) {
    // El aviso es informativo: si falla (sin token, sin chat, red), no debe
    // romper el movimiento de la tarea.
    console.error("no se pudo avisar del movimiento por Telegram:", cause);
  }
}