import type { Db } from "@/lib/supabase/types";
import type { UpdateSettingsInput } from "@/lib/settings/schema";
import type { UserSettings } from "@/lib/types";
import type { Database } from "@/lib/types/database";

type SettingsRow = Database["public"]["Tables"]["user_settings"]["Row"];

function rowToSettings(row: SettingsRow): UserSettings {
  return {
    userId: row.user_id,
    timezone: row.timezone,
    dailyBriefingEnabled: row.daily_briefing_enabled,
    dailyBriefingTime: row.daily_briefing_time.slice(0, 5),
    eveningReviewEnabled: row.evening_review_enabled,
    eveningReviewTime: row.evening_review_time.slice(0, 5),
    telegramChatId: row.telegram_chat_id,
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
