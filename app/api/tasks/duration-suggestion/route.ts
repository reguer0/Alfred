import { suggestDuration } from "@/lib/stats/learned-duration";
import { listTasks } from "@/lib/tasks/service";
import { jsonOk, withAuth } from "@/lib/http/api";

/**
 * Sugerencia de duración aprendida del historial (§30) para el título dado.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const title = searchParams.get("title") ?? "";

  return withAuth(async (db, userId) => {
    const tasks = await listTasks(db, userId);
    return jsonOk({ suggestion: suggestDuration(title, tasks) });
  });
}
