import type { Db } from "@/lib/supabase/types";
import { civilDateKeyIn, localNaiveToUtcIso } from "@/lib/utils/date";
import { describeDuration } from "@/lib/utils/duration";
import type { TaskTemplate } from "@/lib/types";
import type { Database } from "@/lib/types/database";

const MATERIALIZE_HORIZON_DAYS = 7;

interface TemplateRow {
  id: string;
  user_id: string;
  title: string;
  kind: "task" | "break";
  estimated_minutes: number;
  priority: "LOW" | "MEDIUM" | "HIGH";
  recurrence: "DAILY" | "WEEKLY" | "MONTHLY";
  recurrence_days: number[] | null;
  start_time: string;
  active: boolean;
}

function rowToTemplate(row: TemplateRow): TaskTemplate {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    kind: row.kind,
    estimatedMinutes: row.estimated_minutes,
    priority: row.priority,
    recurrence: row.recurrence,
    recurrenceDays: row.recurrence_days,
    startTime: row.start_time,
    active: row.active,
  };
}

export async function createTemplate(
  db: Db,
  userId: string,
  input: Omit<TaskTemplate, "id" | "userId" | "active">
): Promise<TaskTemplate> {
  const { data, error } = await db
    .from("task_templates")
    .insert({
      user_id: userId,
      title: input.title,
      kind: input.kind,
      estimated_minutes: input.estimatedMinutes,
      priority: input.priority,
      recurrence: input.recurrence,
      recurrence_days: input.recurrenceDays,
      start_time: input.startTime,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "No se pudo crear la rutina");
  }

  return rowToTemplate(data);
}

export async function listActiveTemplates(db: Db, userId: string): Promise<TaskTemplate[]> {
  const { data, error } = await db
    .from("task_templates")
    .select("*")
    .eq("user_id", userId)
    .eq("active", true);

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map(rowToTemplate);
}

/** ¿Toca este día para la plantilla? (ISO: 1=lunes … 7=domingo) */
function matchesDay(template: TaskTemplate, isoWeekday: number, dayOfMonth: number): boolean {
  if (template.recurrence === "DAILY") return true;
  if (template.recurrence === "WEEKLY") {
    if (!template.recurrenceDays || template.recurrenceDays.length === 0) return true;
    return template.recurrenceDays.includes(isoWeekday);
  }
  // MONTHLY: recurrence_days guarda días del mes (1-31).
  return template.recurrenceDays?.includes(dayOfMonth) ?? false;
}

/**
 * Genera las ocurrencias concretas de los próximos 7 días para cada
 * plantilla activa. Idempotente: solo crea el día si aún no existe una
 * tarea de esa plantilla para esa fecha.
 */
export async function materializeTemplates(
  db: Db,
  userId: string,
  timezone: string
): Promise<number> {
  const templates = await listActiveTemplates(db, userId);
  if (templates.length === 0) return 0;

  const now = new Date();

  const existing = await db
    .from("tasks")
    .select("source_template_id,scheduled_start")
    .eq("user_id", userId)
    .not("source_template_id", "is", null)
    .gte("scheduled_start", new Date(now.getTime() - 3600_000).toISOString());
  if (existing.error) {
    throw new Error(existing.error.message);
  }

  const taken = new Set(
    (existing.data ?? []).map((row) => {
      const dateKey = row.scheduled_start
        ? civilDateKeyIn(new Date(row.scheduled_start), timezone)
        : "";
      return `${row.source_template_id}#${dateKey}`;
    })
  );

  const inserts: Database["public"]["Tables"]["tasks"]["Insert"][] = [];

  for (let offset = 0; offset < MATERIALIZE_HORIZON_DAYS; offset += 1) {
    const day = new Date(now.getTime() + offset * 24 * 3600_000);
    const dayKey = civilDateKeyIn(day, timezone);
    // Día de la semana ISO en la zona horaria del usuario.
    const weekdayLabel = new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      timeZone: timezone,
    }).format(day);
    const isoWeekday =
      ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(weekdayLabel.slice(0, 3)) + 1;

    for (const template of templates) {
      if (!matchesDay(template, isoWeekday, day.getDate())) continue;
      const key = `${template.id}#${dayKey}`;
      if (taken.has(key)) continue;

      const startIso = localNaiveToUtcIso(`${dayKey}T${template.startTime}`, timezone);
      const endIso = new Date(
        Date.parse(startIso) + template.estimatedMinutes * 60_000
      ).toISOString();
      // La primera ocurrencia ya pasada hoy no se genera retroactivamente.
      if (offset === 0 && Date.parse(endIso) <= now.getTime()) continue;

      inserts.push({
        user_id: userId,
        title: template.title,
        status: "PENDING",
        kind: template.kind,
        estimated_minutes: template.estimatedMinutes,
        priority: template.priority,
        scheduled_start: startIso,
        scheduled_end: endIso,
        source_template_id: template.id,
      });
      taken.add(key);
    }
  }

  if (inserts.length === 0) return 0;

  // El índice único (source_template_id, scheduled_start) hace que
  // materializadores concurrentes no dupliquen días.
  const { error } = await db
    .from("tasks")
    .upsert(inserts, {
      onConflict: "source_template_id,scheduled_start",
      ignoreDuplicates: true,
    });
  if (error) {
    throw new Error(error.message);
  }

  return inserts.length;
}

export async function describeRoutineFrequency(template: TaskTemplate): Promise<string> {
  const dayNames: Record<number, string> = {
    1: "lunes",
    2: "martes",
    3: "miércoles",
    4: "jueves",
    5: "viernes",
    6: "sábado",
    7: "domingo",
  };

  if (template.recurrence === "DAILY") return "todos los días";
  if (
    template.recurrence === "WEEKLY" &&
    template.recurrenceDays &&
    template.recurrenceDays.length > 0
  ) {
    if (
      template.recurrenceDays.length === 5 &&
      [1, 2, 3, 4, 5].every((day) => template.recurrenceDays!.includes(day))
    ) {
      return "de lunes a viernes";
    }
    return `los ${template.recurrenceDays.map((day) => dayNames[day]).join(", ")}`;
  }
  if (template.recurrence === "WEEKLY") return "cada semana";
  return "cada mes";
}

/** Listado legible de las rutinas activas del usuario (comando /rutinas). */
export async function describeTemplates(templates: TaskTemplate[]): Promise<string> {
  if (templates.length === 0) {
    return "No tienes rutinas fijas. Créame una con, por ejemplo, «dormir de 00:30 a 08:45 de lunes a viernes».";
  }

  const lines = templates.map(async (template) => {
    const icon = template.kind === "break" ? "☕" : "•";
    const duration = template.estimatedMinutes
      ? ` (${describeDuration(template.estimatedMinutes)})`
      : "";
    const frequency = await describeRoutineFrequency(template);
    return `${icon} ${template.title} — ${frequency} a las ${template.startTime}${duration}`;
  });

  const resolved = await Promise.all(lines);
  return `Rutinas fijas:\n${resolved.join("\n")}`;
}
