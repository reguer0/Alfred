import { generateLinkCode, unlinkChat } from "@/lib/telegram/linking";
import { jsonOk, withAuth } from "@/lib/http/api";

export async function POST() {
  return withAuth(async (db, userId) =>
    jsonOk({ code: await generateLinkCode(db, userId) })
  );
}

export async function DELETE() {
  return withAuth(async (db, userId) => {
    await unlinkChat(db, userId);
    return jsonOk({ ok: true });
  });
}
