import { computeHoyState } from "@/lib/dashboard/hoy";
import { listEvents } from "@/lib/events/service";
import { listTasks } from "@/lib/tasks/service";
import { sendMessage } from "@/lib/telegram/api";
import {
  isDailyTimeMatch,
  listLinkedUsers,
} from "@/lib/notifications/dispatch";
import {
  civilDateKeyIn,
  dayRangeInTz,
  formatTime,
} from "@/lib/utils/date";
import { describeDuration } from "@/lib/utils/duration";
import type { Db } from "@/lib/supabase/types";

const UNIQUE_VIOLATION = "23505";

async function wasReportSentToday(
  db: Db,
  userId: string,
  type: "DAILY_BRIEFING" | "EVENING_REVIEW",
  timezone: string
): Promise<boolean> {
  const now = new Date();
  const { from, to } = dayRangeInTz(now, timezone);

  const { data } = await db
    .from("notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("type", type)
    .eq("status", "SENT")
    .gte("scheduled_at", new Date(from).toISOString())
    .lt("scheduled_at", new Date(to).toISOString())
    .limit(1);

  return (data?.length ?? 0) > 0;
}

async function recordReport(
  db: Db,
  userId: string,
  type: "DAILY_BRIEFING" | "EVENING_REVIEW"
): Promise<void> {
  const now = new Date();
  const { error } = await db.from("notifications").insert({
    user_id: userId,
    type,
    scheduled_at: now.toISOString(),
    sent_at: now.toISOString(),
    status: "SENT",
    channel: "TELEGRAM",
  });

  if (error && error.code !== UNIQUE_VIOLATION) {
    throw new Error(error.message);
  }
}

/**
 * Daily Briefing (§20) y Evening Review (§21): comprueba la hora de cada
 * usuario en su zona horaria y envía el informe una única vez al día.
 */
export async function dispatchScheduledReports(
  db: Db
): Promise<{ briefings: number; reviews: number }> {
  const users = await listLinkedUsers(db);
  let briefings = 0;
  let reviews = 0;

  for (const user of users) {
    if (
      user.dailyBriefingEnabled &&
      isDailyTimeMatch(user.timezone, user.dailyBriefingTime, new Date()) &&
      !(await wasReportSentToday(db, user.userId, "DAILY_BRIEFING", user.timezone))
    ) {
      try {
        const message = await buildDailyBriefing(db, user.userId, user.timezone);
        await sendMessage(user.chatId, message);
        await recordReport(db, user.userId, "DAILY_BRIEFING");
        briefings += 1;
      } catch (cause) {
        console.error("daily briefing falló:", cause);
      }
    }

    if (
      user.eveningReviewEnabled &&
      isDailyTimeMatch(user.timezone, user.eveningReviewTime, new Date()) &&
      !(await wasReportSentToday(db, user.userId, "EVENING_REVIEW", user.timezone))
    ) {
      try {
        const message = await buildEveningReview(db, user.userId, user.timezone);
        await sendMessage(user.chatId, message);
        await recordReport(db, user.userId, "EVENING_REVIEW");
        reviews += 1;
      } catch (cause) {
        console.error("evening review falló:", cause);
      }
    }
  }

  return { briefings, reviews };
}

export async function buildDailyBriefing(
  db: Db,
  userId: string,
  timezone: string
): Promise<string> {
  const now = new Date();
  const { from, to } = dayRangeInTz(now, timezone);
  const [allTasks, events] = await Promise.all([
    listTasks(db, userId),
    listEvents(db, userId, { from: new Date(from), to: new Date(to) }),
  ]);

  const hoy = computeHoyState(allTasks, events, now);
  const pendingCount = allTasks.filter(
    (task) => task.status === "PENDING" || task.status === "IN_PROGRESS"
  ).length;

  const lines: string[] = ["☀️ Buenos días."];
  lines.push("");
  lines.push(`Tienes ${pendingCount} tareas pendientes.`);

  if (hoy.overdue.length > 0) {
    lines.push("");
    lines.push("🔴 ATRASADAS");
    for (const task of hoy.overdue) {
      lines.push(task.title);
    }
  }

  const todayKey = civilDateKeyIn(now, timezone);
  const todayTasks = hoy.timeline.filter(
    (item) => item.type === "task" && item.startAt && civilDateKeyIn(new Date(item.startAt), timezone) === todayKey
  );

  if (todayTasks.length > 0) {
    lines.push("");
    lines.push("📅 HOY");
    for (const item of todayTasks) {
      lines.push(`${formatTime(item.startAt)} ${item.title}`);
    }
  }

  if (events.length > 0) {
    lines.push("");
    lines.push("📅 REUNIONES");
    for (const event of events) {
      lines.push(`${formatTime(event.startAt)} ${event.title}`);
    }
  }

  if (hoy.estimatedMinutesLeft > 0) {
    lines.push("");
    lines.push(`⏱️ Trabajo estimado: ${describeDuration(hoy.estimatedMinutesLeft)}`);
  }

  lines.push("");
  lines.push("¿Quieres que organice tu día?");

  return lines.join("\n");
}

export async function buildEveningReview(
  db: Db,
  userId: string,
  timezone: string
): Promise<string> {
  const now = new Date();
  const { from, to } = dayRangeInTz(now, timezone);
  const fromIso = new Date(from);
  const toIso = new Date(to);

  const allTasks = await listTasks(db, userId);

  const completedToday = allTasks.filter(
    (task) =>
      task.status === "COMPLETED" &&
      task.kind !== "break" &&
      task.completedAt !== null &&
      new Date(task.completedAt) >= fromIso &&
      new Date(task.completedAt) < toIso
  );

  const breaksToday = allTasks.filter(
    (task) =>
      task.kind === "break" &&
      ((task.completedAt !== null &&
        new Date(task.completedAt) >= fromIso &&
        new Date(task.completedAt) < toIso) ||
        task.status === "IN_PROGRESS" ||
        task.status === "AWAITING_VERIFICATION")
  );

  const pending = allTasks.filter(
    (task) =>
      task.kind !== "break" &&
      (task.status === "PENDING" ||
        task.status === "IN_PROGRESS" ||
        task.status === "AWAITING_VERIFICATION")
  );

  const minutesWorked = completedToday.reduce(
    (total, task) => total + (task.estimatedMinutes ?? 0),
    0
  );

  const minutesBreak = breaksToday.reduce(
    (total, task) => total + (task.estimatedMinutes ?? 0),
    0
  );

  const lines: string[] = ["🌙 Resumen del día"];
  lines.push("");
  lines.push(`✅ Completadas: ${completedToday.length}`);

  if (completedToday.length > 0 && completedToday.length <= 8) {
    for (const task of completedToday) {
      lines.push(`- ${task.title}`);
    }
  }

  lines.push("");
  lines.push(`🔴 Pendientes: ${pending.length}`);
  for (const task of pending.slice(0, 5)) {
    lines.push(`- ${task.title}`);
  }
  if (pending.length > 5) {
    lines.push(`y ${pending.length - 5} más`);
  }

  if (minutesWorked > 0) {
    lines.push("");
    lines.push(`⏱️ Tiempo trabajado: ${describeDuration(minutesWorked)}`);
  }

  if (breaksToday.length > 0 || minutesBreak > 0) {
    const count = breaksToday.length > 0 ? ` (${breaksToday.length})` : "";
    lines.push(`☕ Descanso${count}: ${describeDuration(minutesBreak)}`);
  }

  lines.push("");
  if (pending.length > 0) {
    lines.push("¿Quieres que coloque las pendientes mañana?");
  } else {
    lines.push("Todo al día. Buen descanso.");
  }

  return lines.join("\n");
}
