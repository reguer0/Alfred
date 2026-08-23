import type { Db } from "@/lib/supabase/types";
import type { UpdateSettingsInput } from "@/lib/settings/schema";
import type { PendingProposal, UserSettings } from "@/lib/types";
import type { Database, Json } from "@/lib/types/database";

type SettingsRow = Database["public"]["Tables"]["user_settings"]["Row"];

function toPendingProposal(value: Database["public"]["Tables"]["user_settings"]["Row"]["pending_proposal"]): PendingProposal | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.taskId === "string" &&
    typeof candidate.taskTitle === "string" &&
    typeof candidate.startIso === "string"
  ) {
    return {
      taskId: candidate.taskId,
      taskTitle: candidate.taskTitle,
      startIso: candidate.startIso,
      reason:
        candidate.reason === "manual" ||
        candidate.reason === "overdue_slot" ||
        candidate.reason === "confirm_create" ||
        candidate.reason === "ask_duration" ||
        candidate.reason === "ask_conflict" ||
        candidate.reason === "overrun" ||
        candidate.reason === "extend_conflict"
          ? candidate.reason
          : "manual",
      estimatedMinutes:
        typeof candidate.estimatedMinutes === "number"
          ? candidate.estimatedMinutes
          : null,
      startNow: candidate.startNow === true,
      conflictTaskId:
        typeof candidate.conflictTaskId === "string"
          ? candidate.conflictTaskId
          : null,
      deltaMinutes:
        typeof candidate.deltaMinutes === "number"
          ? candidate.deltaMinutes
          : null,
      kind:
        candidate.kind === "break"
          ? "break"
          : candidate.kind === "task"
            ? "task"
            : null,
      recurrence:
        candidate.recurrence === "DAILY" ||
        candidate.recurrence === "WEEKLY" ||
        candidate.recurrence === "MONTHLY"
          ? candidate.recurrence
          : null,
      recurrenceDays: Array.isArray(candidate.recurrenceDays)
        ? candidate.recurrenceDays.filter(
            (day): day is number => typeof day === "number" && day >= 1 && day <= 31
          )
        : null,
    };
  }
  return null;
}

function rowToSettings(row: SettingsRow): UserSettings {
  return {
    userId: row.user_id,
    timezone: row.timezone,
    dailyBriefingEnabled: row.daily_briefing_enabled,
    dailyBriefingTime: row.daily_briefing_time.slice(0, 5),
    eveningReviewEnabled: row.evening_review_enabled,
    eveningReviewTime: row.evening_review_time.slice(0, 5),
    telegramChatId: row.telegram_chat_id,
    lastTaskId: row.last_task_id,
    pendingProposal: toPendingProposal(row.pending_proposal),
  };
}

async function findSettings(db: Db, userId: string): Promise<SettingsRow | null> {
  const { data, error } = await db
    .from("user_settings")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data;
}

export async function getSettings(db: Db, userId: string): Promise<UserSettings> {
  let row = await findSettings(db, userId);

  if (!row) {
    const { data, error } = await db
      .from("user_settings")
      .upsert({ user_id: userId }, { onConflict: "user_id" })
      .select()
      .single();

    if (error || !data) {
      throw new Error(error?.message ?? "No se pudo crear la configuración");
    }

    row = data;
  }

  return rowToSettings(row);
}

export async function saveLastTask(
  db: Db,
  userId: string,
  taskId: string | null
): Promise<void> {
  const { error } = await db
    .from("user_settings")
    .update({ last_task_id: taskId, updated_at: new Date().toISOString() })
    .eq("user_id", userId);

  if (error) {
    throw new Error(error.message);
  }
}

export async function savePendingProposal(
  db: Db,
  userId: string,
  proposal: PendingProposal | null
): Promise<void> {
  const payload = proposal === null ? null : (JSON.parse(JSON.stringify(proposal)) as Json);

  const { error } = await db
    .from("user_settings")
    .update({
      pending_proposal: payload,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);

  if (error) {
    throw new Error(error.message);
  }
}

export async function updateSettings(
  db: Db,
  userId: string,
  input: UpdateSettingsInput
): Promise<UserSettings> {
  await getSettings(db, userId);

  const patch: Database["public"]["Tables"]["user_settings"]["Update"] = {
    updated_at: new Date().toISOString(),
  };

  if (input.timezone !== undefined) patch.timezone = input.timezone;
  if (input.dailyBriefingEnabled !== undefined)
    patch.daily_briefing_enabled = input.dailyBriefingEnabled;
  if (input.dailyBriefingTime !== undefined)
    patch.daily_briefing_time = input.dailyBriefingTime;
  if (input.eveningReviewEnabled !== undefined)
    patch.evening_review_enabled = input.eveningReviewEnabled;
  if (input.eveningReviewTime !== undefined)
    patch.evening_review_time = input.eveningReviewTime;

  const { data, error } = await db
    .from("user_settings")
    .update(patch)
    .eq("user_id", userId)
    .select()
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "No se pudo actualizar la configuración");
  }

  return rowToSettings(data);
}
