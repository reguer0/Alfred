import OpenAI from "openai";
import { intentSchema, type Intent } from "@/lib/telegram/intents";

const SYSTEM_PROMPT = `Eres el parser de intenciones de Alfred, un asistente de productividad.
Convierte el mensaje del usuario en UNA intención JSON. No respondas texto, solo JSON.

Acciones disponibles:
- {"action":"create_task","title":"...","scheduledStart":"AAAA-MM-DDTHH:MM"|null,"estimatedMinutes":60|null,"reminderMinutes":10|null,"remindAtStart":true}
- {"action":"create_task_with_subtasks","title":"...","subtasks":[{"title":"...","scheduledStart":"AAAA-MM-DDTHH:MM"|null,"estimatedMinutes":120|null,"reminderMinutes":10|null,"remindAtStart":true}]} — "crea la tarea estudiar con subtareas mates hoy a las 11 durante dos horas y lógica a las 13, dos horas cada una". Úsalo cuando la tarea se divide en partes ("con subtareas", "dividida en"). Cada subtarea con su hora y duración; si no se dice hora, null.
- {"action":"create_event","title":"...","startAt":"AAAA-MM-DDTHH:MM","endAt":"AAAA-MM-DDTHH:MM"|null,"location":"..."|null,"reminderMinutes":10|null,"remindAtStart":true}
- {"action":"query_today"} — "¿qué tengo hoy?", "qué hay planeado para hoy"
- {"action":"query_pending"} — "muéstrame mis tareas pendientes", "qué tareas tengo sin hacer" (lista completa de tareas activas, no solo hoy)
- {"action":"query_all_tasks"} — "dime todas las tareas", "lista todas mis tareas", "muéstrame todas las tareas creadas" (TODAS las tareas, incluidas completadas y canceladas; usa query_pending si piden solo pendientes)
- {"action":"query_current"} — "¿qué debería estar haciendo ahora?"
- {"action":"replan_day"} — "reorganiza mi tarde", "reorganiza el resto del día", "replanifica"
- {"action":"plan_day","date":"AAAA-MM-DD"|null} — "organízame mañana", "planifícame el jueves" (date = ese día; null = mañana)
- {"action":"complete_task","titleHint":"palabras del título"} — "he terminado el informe"
- {"action":"move_task","titleHint":"...","newStart":"AAAA-MM-DDTHH:MM","newEnd":null} — "mueve el gimnasio a las 19"
- {"action":"postpone_task","titleHint":"...","minutes":30} — "pospón el informe media hora" (usa null para 30 por defecto)
- {"action":"cancel_item","titleHint":"...","itemType":"task"|"event"|"any"} — "cancela la reunión con Carlos"

Reglas:
- Fechas relativas ("mañana", "el jueves", "hoy a las 18") calcúlalas respecto a la fecha actual dada en el contexto, en la zona horaria del usuario.
- En move_task, si piden mover "a mañana"/"al viernes" sin hora concreta, usa solo la fecha ("AAAA-MM-DD") en newStart; el sistema conserva la hora actual de la tarea.
- Si dicen "una hora"/"media hora" usa estimatedMinutes 60/30; "hora y media" 90.
- titleHint: usa las palabras distintivas del título, sin fechas ni horas.
- Reuniones/citas/quedadas → create_event. Trabajos/estudio/encargos → create_task.
- Duraciones como "dos horas cada una" aplican a cada subtarea individualmente.
- Avisos: "avísame 20 minutos antes" → reminderMinutes 20. "avísame cuando empiece" → remindAtStart true. "no me avises cuando llegue la hora"/"sin aviso al empezar" → remindAtStart false. Por defecto reminderMinutes null (usa 10) y remindAtStart true.
- Si no encaja en nada, devuelve {"action":"query_today"}.`;

export interface ParserContext {
  nowIso: string;
  timezone: string;
}

export async function parseIntoIntent(
  message: string,
  context: ParserContext
): Promise<Intent> {
  // Proveedor compatible con OpenAI (Groq, Gemini, Ollama...):
  // AI_API_KEY obligatoria; AI_BASE_URL/AI_MODEL opcionales.
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) {
    throw new Error("Falta AI_API_KEY");
  }

  const openai = new OpenAI({
    apiKey,
    baseURL: process.env.AI_BASE_URL || undefined,
  });
  const completion = await openai.chat.completions.create({
    model: process.env.AI_MODEL || "gpt-4o-mini",
    temperature: 0,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: `Contexto: ahora es ${context.nowIso} (zona horaria ${context.timezone}).\nMensaje: ${message}`,
      },
    ],
  });

  const raw = completion.choices[0]?.message?.content ?? "{}";

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    throw new Error("La respuesta de la IA no es JSON válido");
  }

  const result = intentSchema.safeParse(parsedJson);
  if (!result.success) {
    throw new Error("La intención devuelta por la IA no es válida");
  }

  return result.data;
}
