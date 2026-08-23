import { listEvents } from "@/lib/events/service";
import { listTasks } from "@/lib/tasks/service";
import { sendMessage } from "@/lib/telegram/api";
import { describeDurationLong } from "@/lib/utils/duration";
import { buildRescheduleProposal, formatClock } from "@/lib/scheduling/propose";
import { getSettings, savePendingProposal } from "@/lib/settings/service";
import { materializeTemplates } from "@/lib/routines/service";
import type { PendingProposal } from "@/lib/types";
import type { Db } from "@/lib/supabase/types";
import type { Database } from "@/lib/types/database";

type NotificationType = Database["public"]["Tables"]["notifications"]["Row"]["type"];
type NotificationInsert = Database["public"]["Tables"]["notifications"]["Insert"];

const TASK_BEFORE_START_MIN = 5;
const LATE_START_MIN = 30;
const IDLE_NUDGE_EVERY_MIN = 45;
const TIME_REMAINING_MIN = 15;
const DEADLINE_WINDOW_MIN = 30;
// Ventana para responder a "¿ya terminaste?" antes de pasar a verificación,
// y cadencia del reclamo mientras la tarea siga sin verificar.
const VERIFICATION_GRACE_MIN = 10;
const VERIFY_EVERY_MIN = 15;
const UNIQUE_VIOLATION = "23505";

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

  return data.id;
}

/**
 * Guarda un contexto de respuesta directa solo si no va a pisar una
 * pregunta más importante o un borrador en curso del usuario.
 */
async function maybeSaveContext(
  db: Db,
  userId: string,
  value: PendingProposal | null
): Promise<void> {
  try {
    const settings = await getSettings(db, userId);
    if (!settings.pendingProposal || settings.pendingProposal.reason === "manual") {
      await savePendingProposal(db, userId, value);
    }
  } catch {
    /* sin contexto abierto no pasa nada */
  }
}

async function collectTaskMessages(
  db: Db,
  user: LinkedUser,
  now: Date,
  dedupeSince: Date
): Promise<PendingMessage[]> {
  const tasks = await listTasks(db, user.userId);
  const messages: PendingMessage[] = [];

  for (const task of tasks) {
    // Tarea en verificación: reclamo periódico hasta que el usuario decida.
    if (task.status === "AWAITING_VERIFICATION") {
      if (!isWithinActiveHours(now, user)) continue;
      const verifySince = new Date(now.getTime() - VERIFY_EVERY_MIN * 60_000);
      if (
        !(await alreadyNotified(db, user.userId, "VERIFY_NUDGE", verifySince, task.id))
      ) {
        messages.push({
          type: "VERIFY_NUDGE",
          taskId: task.id,
          text: `Sigo sin saber qué pasó con "${task.title}". Di "completa la tarea", cuánto más necesitaste ("15 min más") o "cancélala".`,
        });
      }
      continue;
    }

    if (!["PENDING", "IN_PROGRESS"].includes(task.status)) continue;

    // Aviso previo al inicio: solo tiene sentido para tareas sin empezar.
    if (task.scheduledStart && task.status === "PENDING") {
      const start = new Date(task.scheduledStart);
      const untilStart = (start.getTime() - now.getTime()) / 60_000;

      if (
        untilStart <= TASK_BEFORE_START_MIN &&
        untilStart > -LATE_START_MIN &&
        !(await alreadyNotified(db, user.userId, "BEFORE_START", dedupeSince, task.id))
      ) {
        messages.push({
          type: "BEFORE_START",
          taskId: task.id,
          text:
            untilStart > 0
              ? `En ${describeDurationLong(untilStart)} empieza "${task.title}". ¿La vas a hacer? Di "ponla en progreso", "pásala a otra hora" o "cancela la tarea".`
              : `Toca empezar: "${task.title}". ¿La empiezas? Di "ponla en progreso", "pásala a otra hora" o "cancela la tarea".`,
        });
      }
    }

    if (task.scheduledEnd && task.status === "IN_PROGRESS") {
      const end = new Date(task.scheduledEnd);
      const remaining = (end.getTime() - now.getTime()) / 60_000;

      if (
        remaining <= TIME_REMAINING_MIN &&
        remaining > 0 &&
        !(await alreadyNotified(db, user.userId, "TIME_REMAINING", dedupeSince, task.id))
      ) {
        messages.push({
          type: "TIME_REMAINING",
          taskId: task.id,
          text: `Te quedan ${describeDurationLong(remaining)} para terminar ${task.title}.`,
        });
      }

      // Bot activo: pregunta al pasar su fin y, si nadie responde dentro de
      // la ventana de gracia, la pasa a verificación de finalización.
      const overrunMin = -remaining;
      if (
        overrunMin >= VERIFICATION_GRACE_MIN &&
        overrunMin < 12 * 60
      ) {
        const { error: verifyError } = await db
          .from("tasks")
          .update({ status: "AWAITING_VERIFICATION" })
          .eq("id", task.id)
          .eq("status", "IN_PROGRESS");
        if (verifyError) {
          throw new Error(verifyError.message);
        }

        messages.push({
          type: "VERIFY_NUDGE",
          taskId: task.id,
          text: `Pasó el final de "${task.title}" hace ${describeDurationLong(Math.floor(overrunMin))} y no me has dicho nada. La pongo en verificación: di "completa la tarea", cuánto más fue ("15 min más") o "cancélala".`,
        });
      } else if (
        overrunMin >= 0 &&
        !(await alreadyNotified(db, user.userId, "OVERRUN", dedupeSince, task.id))
      ) {
        messages.push({
          type: "OVERRUN",
          taskId: task.id,
          text: `¿Ya terminaste "${task.title}"? Di "completa la tarea" o cuánto más necesitas ("15 min más").`,
        });

        // Contexto de respuesta directa para el siguiente mensaje del
        // usuario (sin gastar IA). No se pisa una pregunta más importante.
        await maybeSaveContext(db, user.userId, {
          taskId: task.id,
          taskTitle: task.title,
          startIso: task.scheduledEnd!,
          reason: "overrun",
          estimatedMinutes: null,
        });
      }
    }

    if (task.deadline) {
      const deadline = new Date(task.deadline);
      const untilDeadline = (deadline.getTime() - now.getTime()) / 60_000;

      if (
        untilDeadline <= DEADLINE_WINDOW_MIN &&
        untilDeadline > 0 &&
        !(await alreadyNotified(db, user.userId, "DEADLINE", dedupeSince, task.id))
      ) {
        messages.push({
          type: "DEADLINE",
          taskId: task.id,
          text: `Tu deadline de ${task.title} es en ${describeDurationLong(untilDeadline)}.`,
        });
      }
    }

    if (
      task.scheduledEnd &&
      task.status === "PENDING"
    ) {
      const end = new Date(task.scheduledEnd);
      const overdueMin = (now.getTime() - end.getTime()) / 60_000;

      if (
        overdueMin >= 0 &&
        overdueMin < 12 * 60 &&
        !(await alreadyNotified(db, user.userId, "OVERDUE", dedupeSince, task.id))
      ) {
        const proposal = await buildRescheduleProposal({
          db,
          userId: user.userId,
          timezone: user.timezone,
          eveningReviewTime: user.eveningReviewTime,
          task,
          now,
          saveProposal: (value) => maybeSaveContext(db, user.userId, value),
        });
        messages.push({
          type: "OVERDUE",
          taskId: task.id,
          text: `"${task.title}" se quedó sin hacer (terminaba a las ${formatClock(
            task.scheduledEnd,
            user.timezone
          )}). ${proposal}`,
        });
      }
    }
  }

  // Bot activo: sin nada en marcha NI en verificación, y con pendientes,
  // empujar cada 45 min dentro del horario activo del usuario
  // (briefing → revisión nocturna).
  const workingOn = tasks.find((task) => task.status === "IN_PROGRESS");
  const awaitingVerification = tasks.some(
    (task) => task.status === "AWAITING_VERIFICATION"
  );
  if (!workingOn && !awaitingVerification && isWithinActiveHours(now, user)) {
    const pending = tasks.filter((task) => task.status === "PENDING");
    const idleSince = new Date(now.getTime() - IDLE_NUDGE_EVERY_MIN * 60_000);

    if (
      pending.length > 0 &&
      !(await alreadyNotified(db, user.userId, "IDLE_NUDGE", idleSince))
    ) {
      const top = [...pending].sort(
        (a, b) =>
          compareOptional(a.deadline, b.deadline) ||
          compareOptional(a.scheduledStart, b.scheduledStart)
      )[0];

      messages.push({
        type: "IDLE_NUDGE",
        text: `Llevas un rato sin ninguna tarea en marcha. Siguiente pendiente: "${top.title}". Di "pon "${top.title}" en progreso" cuando te pongas.`,
      });
    }
  }

  return messages;
}

function compareOptional(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.localeCompare(b);
}

function civilMinutesIn(timezone: string, now: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: timezone,
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get("hour") * 60 + get("minute");
}

function isWithinActiveHours(now: Date, user: LinkedUser): boolean {
  const current = civilMinutesIn(user.timezone, now);
  const [startH, startM] = user.dailyBriefingTime.slice(0, 5).split(":").map(Number);
  const [endH, endM] = user.eveningReviewTime.slice(0, 5).split(":").map(Number);
  return current >= startH * 60 + startM && current <= endH * 60 + endM;
}

async function collectEventMessages(
  db: Db,
  user: LinkedUser,
  now: Date,
  dedupeSince: Date
): Promise<PendingMessage[]> {
  const horizon = new Date(now.getTime() + 24 * 3600_000);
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
      !(await alreadyNotified(db, user.userId, "BEFORE_START", dedupeSince, undefined, event.id))
    ) {
      messages.push({
        type: "BEFORE_START",
        eventId: event.id,
        text: `En ${describeDurationLong(untilStart)} tienes ${event.title}.`,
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
    // Reserva ANTES de enviar: el índice único actúa de cerrojo y evita
    // duplicados si dos dispatchers concurrentes escanean a la vez.
    let reservedId: string | null = null;
    try {
      reservedId = await recordNotification(db, {
        user_id: user.userId,
        task_id: message.taskId ?? null,
        event_id: message.eventId ?? null,
        type: message.type,
        scheduled_at: now.toISOString(),
        sent_at: now.toISOString(),
        status: "SENT",
        channel: "TELEGRAM",
      });

      if (!reservedId) continue; // otro dispatcher ya lo envió

      await sendMessage(user.chatId, message.text);
      sent += 1;
    } catch (cause) {
      console.error(`no se pudo enviar a ${user.chatId}:`, cause);

      if (reservedId) {
        try {
          await db
            .from("notifications")
            .update({ status: "FAILED" })
            .eq("id", reservedId);
        } catch {
          /* noop */
        }
      } else {
        try {
          await db.from("notifications").insert({
            user_id: user.userId,
            task_id: message.taskId ?? null,
            event_id: message.eventId ?? null,
            type: message.type,
            scheduled_at: now.toISOString(),
            status: "FAILED",
            channel: "TELEGRAM",
          });
        } catch {
          /* noop */
        }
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
  const dedupeSince = new Date(now.getTime() - 6 * 3600_000);
  let total = 0;

  for (const user of users) {
    // Rutinas fijas: asegura las ocurrencias de los próximos 7 días.
    try {
      await materializeTemplates(db, user.userId, user.timezone);
    } catch (cause) {
      console.error("materialize error:", cause);
    }

    const [taskMessages, eventMessages] = await Promise.all([
      collectTaskMessages(db, user, now, dedupeSince),
      collectEventMessages(db, user, now, dedupeSince),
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
