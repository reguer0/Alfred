import OpenAI from "openai";
import {
  planResponseSchema,
  type PlanCandidate,
  type PlanEventBlock,
} from "@/lib/planning/schema";

const SYSTEM_PROMPT = `Eres el planificador de Alfred, un asistente de productividad.
Recibes las tareas pendientes de un usuario y los eventos fijos de un día.
Devuelve UN JSON con una propuesta de horario para ese día. No respondas texto, solo JSON.

Formato de respuesta:
{"slots":[{"taskId":"...","start":"HH:MM","durationMinutes":60}]}

Reglas:
- Coloca cada tarea en un hueco libre, sin solapar eventos ni otras tareas.
- Respeta las horas límite (deadline) si las hay: la tarea debe terminar antes.
- Ordena el día con sentido: lo más importante o urgente primero; agrupa
  tareas similares; deja descansos cortos entre bloques largos.
- Usa durationMinutes = minutos estimados de la tarea (o uno razonable si no tiene).
- No inventes tareas: usa solo los taskId dados. Puedes omitir tareas si no caben.`;

export interface PlanRequestContext {
  candidates: PlanCandidate[];
  events: PlanEventBlock[];
  targetDay: string;
  timezone: string;
  nowIso: string;
}

/**
 * Pide a la IA una propuesta de horario para el día objetivo (§29).
 * La propuesta SIEMPRE se valida en el backend antes de aplicarse;
 * aquí solo se parsea y se comprueba la forma del JSON.
 */
export async function suggestDayPlan(context: PlanRequestContext): Promise<unknown> {
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) {
    throw new Error("Falta AI_API_KEY");
  }

  const tasksForPrompt = context.candidates.map((task) => ({
    taskId: task.id,
    title: task.title,
    estimatedMinutes: task.estimatedMinutes,
    deadline: task.deadline,
  }));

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
        content: `Contexto: ahora es ${context.nowIso}, zona horaria ${context.timezone}.
Día a planificar: ${context.targetDay}.
Tareas pendientes: ${JSON.stringify(tasksForPrompt)}
Eventos fijos (no movibles): ${JSON.stringify(
          context.events.map((event) => ({
            title: event.title,
            startAt: event.startAt,
            endAt: event.endAt,
          }))
        )}`,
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

  const result = planResponseSchema.safeParse(parsedJson);
  if (!result.success) {
    throw new Error("La propuesta de la IA no tiene el formato esperado");
  }

  return result.data;
}
