import { sendMessage } from "@/lib/telegram/api";
import { getSettings } from "@/lib/settings/service";
import { formatTimeIn } from "@/lib/utils/date";
import { describeDay, escapeHtml } from "@/lib/notifications/format";
import type { Db } from "@/lib/supabase/types";
import type { Task } from "@/lib/types";

/**
 * Avisa por Telegram cuando se crea una tarea desde el calendario (clic en una
 * hora vacía). Si el usuario no tiene Telegram vinculado, no hace nada.
 */
export async function notifyTaskCreated(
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
      `➕ Creada en tu calendario: <b>${escapeHtml(task.title)}</b> para ${describeDay(task.scheduledStart, settings.timezone)} a las ${range}.`
    );
  } catch (cause) {
    // El aviso es informativo: si falla (sin token, sin chat, red), no debe
    // romper la creación de la tarea.
    console.error("no se pudo avisar de la tarea creada por Telegram:", cause);
  }
}