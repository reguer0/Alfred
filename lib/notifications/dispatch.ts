import { listEvents } from "@/lib/events/service";
import { listTasks } from "@/lib/tasks/service";
import { sendMessage } from "@/lib/telegram/api";
import { describeDurationLong } from "@/lib/utils/duration";
import type { Db } from "@/lib/supabase/types";
import type { Database } from "@/lib/types/database";

type NotificationType = Database["public"]["Tables"]["notifications"]["Row"]["type"];
type NotificationInsert = Database["public"]["Tables"]["notifications"]["Insert"];

const TASK_BEFORE_START_MIN = 10;
const AT_START_WINDOW_MIN = 15;
const TIME_REMAINING_MIN = 15;
const DEADLINE_WINDOW_MIN = 30;
const UNIQUE_VIOLATION = "23505";
// El schema permite avisos de hasta 7 días antes; sin este horizonte los
// recordatorios de eventos con reminderMinutes > 24 h nunca saldrían a su
// hora (se recortaban a ~24 h antes en la consulta de eventos).
const EVENT_HORIZON_MS = 7 * 24 * 3600_000;

interface LinkedUser {
  userId: string;
  chatId: string;
  timezone: string;
  dailyBriefingEnabled: boolean;
  dailyBriefingTime: string;
  eveningReviewEnabled: boolean;
  eveningReviewTime: string;
}

export async function listLinkedUsers(db: Db): Promise<LinkedUser[]> {
  const { data, error } = await db
    .from("user_settings")
    .select(
      "user_id, telegram_chat_id, timezone, daily_briefing_enabled, daily_briefing_time, evening_review_enabled, evening_review_time"
    )
    .not("telegram_chat_id", "is", null);

  if (error) {
    throw new Error(error.message);
  }

  return data.map((row) => ({
    userId: row.user_id,
    chatId: row.telegram_chat_id as string,
    timezone: row.timezone,
    dailyBriefingEnabled: row.daily_briefing_enabled,
    dailyBriefingTime: row.daily_briefing_time.slice(0, 5),
    eveningReviewEnabled: row.evening_review_enabled,
    eveningReviewTime: row.evening_review_time.slice(0, 5),
  }));
}

interface PendingMessage {
  type: NotificationType;
  text: string;
  taskId?: string;
  eventId?: string;
}

async function alreadyNotified(
  db: Db,
  userId: string,
  type: NotificationType,
  since: Date,
  taskId?: string,
  eventId?: string
): Promise<boolean> {
  let query = db
    .from("notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("type", type)
    .gte("scheduled_at", since.toISOString())
    .in("status", ["SCHEDULED", "SENT"])
    .limit(1);

  if (taskId) {
    query = query.eq("task_id", taskId);
  } else if (eventId) {
    query = query.eq("event_id", eventId);
  }

  const { data } = await query;
  return (data?.length ?? 0) > 0;
}

async function recordNotification(
  db: Db,
  insert: NotificationInsert
): Promise<string | null> {
  const { data, error } = await db
    .from("notifications")
    .insert(insert)
    .select("id")
    .single();

  if (error?.code === UNIQUE_VIOLATION) {
    return null;
  }
  if (error) {
    throw new Error(error.message);
  }
  if (!data) {
    throw new Error("No se pudo registrar la notificación");
  }

  return data.id;
}

async function collectTaskMessages(
  db: Db,
  user: LinkedUser,
  now: Date
): Promise<PendingMessage[]> {
  const tasks = await listTasks(db, user.userId);
  // Las contenedoras agrupan subtareas; los avisos corresponden a los
  // bloques reales (las hojas), no al padre.
  const containers = new Set<string>();
  for (const task of tasks) {
    if (task.parentTaskId) {
      containers.add(task.parentTaskId);
    }
  }
  const messages: PendingMessage[] = [];

  for (const task of tasks) {
    if (containers.has(task.id)) continue;
    if (!["PENDING", "IN_PROGRESS"].includes(task.status)) continue;

    if (task.scheduledStart) {
      const start = new Date(task.scheduledStart);
      const untilStart = (start.getTime() - now.getTime()) / 60_000;
      // Minutos antes configurables por tarea (por defecto 10).
      const beforeMin = task.reminderMinutes ?? TASK_BEFORE_START_MIN;

      if (
        untilStart <= beforeMin &&
        untilStart > 0 &&
        !(await alreadyNotified(
          db,
          user.userId,
          "BEFORE_START",
          new Date(start.getTime() - beforeMin * 60_000),
          task.id
        ))
      ) {
        messages.push({
          type: "BEFORE_START",
          taskId: task.id,
          text: `En ${describeDurationLong(untilStart)} tienes ${task.title}.`,
        });
      }

      // Aviso al llegar la hora, salvo que la tarea lo tenga desactivado.
      if (
        task.remindAtStart &&
        untilStart <= 0 &&
        untilStart > -AT_START_WINDOW_MIN &&
        !(await alreadyNotified(
          db,
          user.userId,
          "AT_START",
          new Date(start.getTime() - AT_START_WINDOW_MIN * 60_000),
          task.id
        ))
      ) {
        messages.push({
          type: "AT_START",
          taskId: task.id,
          text: `Empieza ahora: ${task.title}.`,
        });
      }
    }

    if (task.scheduledEnd && task.status === "IN_PROGRESS") {
      const end = new Date(task.scheduledEnd);
      const remaining = (end.getTime() - now.getTime()) / 60_000;

      if (
        remaining <= TIME_REMAINING_MIN &&
        remaining > 0 &&
        !(await alreadyNotified(
          db,
          user.userId,
          "TIME_REMAINING",
          new Date(end.getTime() - TIME_REMAINING_MIN * 60_000),
          task.id
        ))
      ) {
        messages.push({
          type: "TIME_REMAINING",
          taskId: task.id,
          text: `Te quedan ${describeDurationLong(remaining)} para terminar ${task.title}.`,
        });
      }
    }

    if (task.deadline) {
      const deadline = new Date(task.deadline);
      const untilDeadline = (deadline.getTime() - now.getTime()) / 60_000;

      if (
        untilDeadline <= DEADLINE_WINDOW_MIN &&
        untilDeadline > 0 &&
        !(await alreadyNotified(
          db,
          user.userId,
          "DEADLINE",
          new Date(deadline.getTime() - DEADLINE_WINDOW_MIN * 60_000),
          task.id
        ))
      ) {
        messages.push({
          type: "DEADLINE",
          taskId: task.id,
          text: `Tu deadline de ${task.title} es en ${describeDurationLong(untilDeadline)}.`,
        });
      }
    }

    // Solo tareas que nunca empezaron: una completada/cancelada no debe
    // seguir recibiendo "debería haber terminado".
    if (task.scheduledEnd && task.status === "PENDING") {
      const end = new Date(task.scheduledEnd);
      const overdueMin = (now.getTime() - end.getTime()) / 60_000;

      if (
        overdueMin >= 0 &&
        overdueMin < 12 * 60 &&
        !(await alreadyNotified(
          db,
          user.userId,
          "OVERDUE",
          new Date(end.getTime()),
          task.id
        ))
      ) {
        messages.push({
          type: "OVERDUE",
          taskId: task.id,
          text: `${task.title} debería haber terminado hace ${describeDurationLong(overdueMin)}. ¿La completas, la mueves o la cancelas?`,
        });
      }
    }
  }

  return messages;
}

async function collectEventMessages(
  db: Db,
  user: LinkedUser,
  now: Date
): Promise<PendingMessage[]> {
  const horizon = new Date(now.getTime() + EVENT_HORIZON_MS);
  const events = await listEvents(db, user.userId, {
    from: new Date(now.getTime() - 3600_000),
    to: horizon,
  });

  const messages: PendingMessage[] = [];

  for (const event of events) {
    if (event.status !== "CONFIRMED") continue;

    const reminder = event.reminderMinutes ?? 10;
    const start = new Date(event.startAt);
    const untilStart = (start.getTime() - now.getTime()) / 60_000;

    if (
      untilStart <= reminder &&
      untilStart > 0 &&
      !(await alreadyNotified(
        db,
        user.userId,
        "BEFORE_START",
        new Date(start.getTime() - reminder * 60_000),
        undefined,
        event.id
      ))
    ) {
      messages.push({
        type: "BEFORE_START",
        eventId: event.id,
        text: `En ${describeDurationLong(untilStart)} tienes ${event.title}.`,
      });
    }

    // Aviso al llegar la hora, salvo que el evento lo tenga desactivado.
    if (
      event.remindAtStart &&
      untilStart <= 0 &&
      untilStart > -AT_START_WINDOW_MIN &&
      !(await alreadyNotified(
        db,
        user.userId,
        "AT_START",
        new Date(event.startAt),
        undefined,
        event.id
      ))
    ) {
      messages.push({
        type: "AT_START",
        eventId: event.id,
        text: `Empieza ahora: ${event.title}.`,
      });
    }
  }

  return messages;
}

async function deliver(
  db: Db,
  user: LinkedUser,
  messages: PendingMessage[],
  now: Date
): Promise<number> {
  let sent = 0;

  for (const message of messages) {
    // Registrar primero evita duplicados: si el índice único del día ya
    // tiene este aviso (mismo usuario, tipo y destino), se descarta sin
    // enviar. Si no se puede registrar, tampoco se envía (así no hay
    // mensajes entregados que después no se puedan deduplicar).
    let recordedId: string | null;
    try {
      recordedId = await recordNotification(db, {
        user_id: user.userId,
        task_id: message.taskId ?? null,
        event_id: message.eventId ?? null,
        type: message.type,
        scheduled_at: now.toISOString(),
        sent_at: now.toISOString(),
        status: "SENT",
        channel: "TELEGRAM",
      });
    } catch (cause) {
      console.error(`no se pudo registrar el aviso para ${user.chatId}:`, cause);
      continue;
    }

    if (!recordedId) {
      continue;
    }

    try {
      await sendMessage(user.chatId, message.text);
      sent += 1;
    } catch (cause) {
      console.error(`no se pudo enviar a ${user.chatId}:`, cause);
      try {
        await db
          .from("notifications")
          .update({ status: "FAILED" })
          .eq("id", recordedId);
      } catch {
        // Si tampoco se puede registrar el fallo, nada más que hacer.
      }
    }
  }

  return sent;
}

/**
 * Escaneo periódico (guia.txt §22, §19): recorre los usuarios vinculados
 * y envía por Telegram los recordatorios vencidos sin duplicar. El estado
 * se deriva siempre de la base de datos, por eso mover o posponer no
 * requiere recalcular jobs (§17).
 */
export async function dispatchDueNotifications(db: Db): Promise<number> {
  const users = await listLinkedUsers(db);
  const now = new Date();
  let total = 0;

  for (const user of users) {
    const [taskMessages, eventMessages] = await Promise.all([
      collectTaskMessages(db, user, now),
      collectEventMessages(db, user, now),
    ]);

    total += await deliver(db, user, [...taskMessages, ...eventMessages], now);
  }

  return total;
}

export function isDailyTimeMatch(timezone: string, targetTime: string, now: Date): boolean {
  const parts = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: timezone,
  }).formatToParts(now);

  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const currentMinutes = get("hour") * 60 + get("minute");
  const [h, m] = targetTime.slice(0, 5).split(":").map(Number);
  const targetMinutes = h * 60 + m;

  return currentMinutes >= targetMinutes;
}
