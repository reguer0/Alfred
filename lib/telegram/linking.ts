import type { Db } from "@/lib/supabase/types";

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_TTL_MINUTES = 15;

function randomCode(length = 6): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

export async function generateLinkCode(db: Db, userId: string): Promise<string> {
  const code = randomCode();
  const expiresAt = new Date(Date.now() + CODE_TTL_MINUTES * 60_000).toISOString();

  const { error } = await db
    .from("user_settings")
    .update({
      telegram_link_code: code,
      telegram_link_expires_at: expiresAt,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);

  if (error) {
    throw new Error(error.message);
  }

  return code;
}

export interface LinkResult {
  linked: boolean;
}

export async function linkChatByCode(
  db: Db,
  chatId: number,
  code: string
): Promise<LinkResult> {
  const normalized = code.trim().toUpperCase();

  const { data: settings, error: findError } = await db
    .from("user_settings")
    .select("user_id")
    .eq("telegram_link_code", normalized)
    .gt("telegram_link_expires_at", new Date().toISOString())
    .maybeSingle();

  if (findError) {
    throw new Error(findError.message);
  }

  if (!settings) {
    return { linked: false };
  }

  const { error: updateError } = await db
    .from("user_settings")
    .update({
      telegram_chat_id: String(chatId),
      telegram_link_code: null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", settings.user_id);

  if (errorIsUniqueViolation(updateError)) {
    return { linked: false };
  }
  if (updateError) {
    throw new Error(updateError.message);
  }

  return { linked: true };
}

export async function unlinkChat(db: Db, userId: string): Promise<void> {
  const { error } = await db
    .from("user_settings")
    .update({
      telegram_chat_id: null,
      telegram_link_code: null,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);

  if (error) {
    throw new Error(error.message);
  }
}

export async function getLinkedUserId(db: Db, chatId: number): Promise<string | null> {
  const { data, error } = await db
    .from("user_settings")
    .select("user_id")
    .eq("telegram_chat_id", String(chatId))
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data?.user_id ?? null;
}

function errorIsUniqueViolation(error: { code?: string } | null): boolean {
  return error?.code === "23505";
}
