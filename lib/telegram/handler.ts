import { computeHoyState } from "@/lib/dashboard/hoy";
import {
  cancelEvent,
  createEvent,
  listEvents,
} from "@/lib/events/service";
import {
  createTask,
  deleteTask,
  getTask,
  listTasks,
  moveTask,
  runTaskAction,
  updateTask,
} from "@/lib/tasks/service";
import { completeTask } from "@/lib/tasks/service";
import { getSettings, saveLastTask, savePendingProposal } from "@/lib/settings/service";
import { resetScheduleNotifications } from "@/lib/notifications/service";
import { createTemplate, describeRoutineFrequency, describeTemplates, listActiveTemplates, materializeTemplates } from "@/lib/routines/service";
import { buildRescheduleProposal, findSlotToday } from "@/lib/scheduling/propose";
import { findMostSimilarTask } from "@/lib/text/similarity";
import { shiftScheduledTasksFrom } from "@/lib/tasks/service";
import { parseDurationText } from "@/lib/utils/duration-parse";
import { parseIntoIntent } from "@/lib/ai/parser";
import type { Intent } from "@/lib/telegram/intents";
import { getLinkedUserId, linkChatByCode } from "@/lib/telegram/linking";
import { civilDateKeyIn, civilTimeIn, dayRangeInTz, localNaiveToUtcIso } from "@/lib/utils/date";
import { describeDuration } from "@/lib/utils/duration";
import type { Db } from "@/lib/supabase/types";
import type { Event, PendingProposal, Task, TaskPriority, TaskStatus } from "@/lib/types";

const HELP_TEXT = `Puedes decirme cosas como:

Crear
• "Añádeme hacer pecho mañana a las 18 durante una hora"
• "Descanso de 15 min" (los descansos no cuentan como tiempo trabajado)
• "Dormir de 00:00 a 08:30 todos los días" (rutina fija)
• "Reunión de trabajo de 9:45 a 10:00 de lunes a viernes" (rutina fija)
• "Ponme reunión con Carlos mañana a las 12 y avísame 10 minutos antes"

Consultar
• "¿Qué estoy haciendo ahora?"
• "¿Qué tengo pendiente hoy?"
• "¿Qué tengo el viernes?"
• "¿Cuándo tengo previsto hacer el gimnasio?"
• "¿Qué rutinas tengo?" (o /rutinas)

Modificar
• "Mueve el gimnasio a las 19:00"
• "Pon la compra como prioridad alta"
• "Cambia la duración del informe a 90 minutos"
• "Márcala como completada" / "Ponla en progreso"
• "No puedo hoy, pásalo a mañana"
• "Reorganiza mi tarde"

Eliminar
• "Borra la tarea del gimnasio"
• "Cancela la reunión con Carlos"`;

const UNKNOWN_TEXT = `Hmm, eso se sale de lo que puedo gestionar. Puedo ayudarte con tareas y eventos: crearlos, consultarlos, modificarlos o eliminarlos. Prueba con /help para ver ejemplos.`;

const LINK_INSTRUCTIONS = `Hola. Para usar Alfred necesito vincular esta cuenta con tu dashboard.

1. Entra en Configuración del dashboard
2. Genera un código de vinculación
3. Envíame: /start TU_CODIGO`;

export async function handleTelegramMessage(
  db: Db,
  chatId: number,
  text: string
): Promise<string> {
  const trimmed = text.trim();

  if (trimmed.startsWith("/start")) {
    return handleStart(db, chatId, trimmed);
  }
  if (trimmed.startsWith("/help")) {
    return HELP_TEXT;
  }
  if (trimmed.startsWith("/rutinas")) {
    const userId = await getLinkedUserId(db, chatId);
    if (!userId) return LINK_INSTRUCTIONS;
    return describeTemplates(await listActiveTemplates(db, userId));
  }

  const userId = await getLinkedUserId(db, chatId);
  if (!userId) {
    return LINK_INSTRUCTIONS;
  }

  const settings = await getSettings(db, userId);
  const now = new Date();

  // Respuesta corta (sí/no) a una propuesta pendiente: no pasa por el parser.
  const pendingProposal = settings.pendingProposal;
  if (pendingProposal) {
    const handled = await handlePendingContext(
      db,
      userId,
      settings.timezone,
      pendingProposal,
      trimmed
    );
    if (handled !== null) {
      return handled;
    }
  }

  let intents: Intent[];
  try {
    intents = await parseIntoIntent(trimmed, {
      nowIso: now.toISOString(),
      timezone: settings.timezone,
    });
  } catch (cause) {
    console.error("parser error:", cause);
    return "No he entendido el mensaje. Prueba con /help para ver ejemplos.";
  }

    // Las acciones nuevas dejan obsoleta cualquier propuesta ANTERIOR al
    // turno (las que el propio turno pueda crear se guardan después).
    const touchesTasks = intents.some(
      (intent) =>
        intent.action !== "unknown" &&
        !intent.action.startsWith("query") &&
        intent.action !== "reorganize_afternoon"
    );
    if (touchesTasks && settings.pendingProposal) {
      await savePendingProposal(db, userId, null).catch(() => undefined);
    }

    try {
      const replies: string[] = [];
      for (const intent of intents) {
        replies.push(await executeIntent(db, userId, intent, settings.timezone));
      }
      return replies.join("\n");
    } catch (cause) {
    console.error("intent error:", cause);
    return cause instanceof Error && cause.message
      ? `⚠️ ${cause.message}`
      : "⚠️ No he podido hacer eso. Inténtalo de nuevo.";
  }
}

// ─── Propuestas de replanificación ──────────────────────────────────────────

const AFFIRMATIVE_WORDS = new Set([
  "si", "vale", "ok", "okay", "dale", "hecho", "vamos",
  "claro", "perfecto", "genial", "hazlo", "adelante",
]);

function classifyShortAnswer(text: string): "yes" | "no" | null {
  const clean = normalizeText(text)
    .replace(/[^\p{L}\s]/gu, "")
    .trim();
  const words = clean.split(/\s+/).filter(Boolean);

  if (words.length === 0 || words.length > 3) return null;
  if (words.every((word) => AFFIRMATIVE_WORDS.has(word))) return "yes";
  if (/^(ahora |todavia |por ahora )*no(p)?$/.test(clean)) return "no";

  return null;
}

/**
 * Contextos con respuesta pendiente (propuesta de hueco, duración que
 * falta, conflicto de solapamiento). Devuelve la respuesta si el mensaje
 * era para ese contexto, o null para seguir con el parser normal.
 */
async function handlePendingContext(
  db: Db,
  userId: string,
  timezone: string,
  proposal: PendingProposal,
  raw: string
): Promise<string | null> {
  // "¿Ya terminaste X?" abierta por el dispatcher: se responde aquí sin IA.
  if (proposal.reason === "overrun") {
    return settleOverrunAnswer(db, userId, timezone, proposal, raw);
  }

  if (proposal.reason === "extend_conflict") {
    const reply = await settleExtendConflictAnswer(db, userId, timezone, proposal, raw);
    if (reply !== null) return reply;

    const answer = classifyShortAnswer(raw);
    if (answer === "no") {
      await savePendingProposal(db, userId, null).catch(() => undefined);
      return `Vale, "${proposal.taskTitle}" acaba como estaba.`;
    }
    return null;
  }

  if (proposal.reason === "ask_duration") {
    const minutes = parseDurationText(raw);
    if (minutes !== null) {
      return finalizeCreateFromDraft(db, userId, timezone, {
        ...proposal,
        estimatedMinutes: minutes,
      });
    }

    const answer = classifyShortAnswer(raw);
    if (answer === "no") {
      await savePendingProposal(db, userId, null).catch(() => undefined);
      return `Vale, no creo "${proposal.taskTitle}".`;
    }
    if (answer === "yes") {
      return `Necesito una duración: di "30 min", "1 hora", "hora y media"...`;
    }

    // No parece una respuesta al contexto: sigue el flujo normal.
    return null;
  }

  if (proposal.reason === "ask_conflict") {
    const reply = await settleConflictAnswer(db, userId, timezone, proposal, raw);
    if (reply !== null) return reply;

    const answer = classifyShortAnswer(raw);
    if (answer === "no") {
      await savePendingProposal(db, userId, null).catch(() => undefined);
      return `Vale, no creo "${proposal.taskTitle}".`;
    }

    // Cualquier otra cosa se procesa con normalidad.
    return null;
  }

  const answer = classifyShortAnswer(raw);
  if (answer) {
    return settlePendingProposal(db, userId, proposal, answer, timezone);
  }

  return null;
}

async function findFirstOverlap(
  db: Db,
  userId: string,
  startIso: string,
  durationMinutes: number,
  excludeTaskId?: string
): Promise<Task | null> {  const startMs = Date.parse(startIso);
  const endMs = startMs + durationMinutes * 60_000;

  const tasks = await listTasks(db, userId);
  const hits = tasks.filter(
    (task) =>
      task.id !== excludeTaskId &&
      isActiveTask(task) &&
      task.scheduledStart &&
      task.scheduledEnd &&
      Date.parse(task.scheduledStart) < endMs &&
      Date.parse(task.scheduledEnd) > startMs
  );

  return (
    hits.sort((a, b) => a.scheduledStart!.localeCompare(b.scheduledStart!))[0] ??
    null
  );
}

// ─── Ampliar tiempo / verificación de finalización ─────────────────────────

const OVERRUN_COMPLETE_RE =
  /\b(completa|completada|completado|completala|terminad[ao]s?|termine|termine|hecho|acabad[ao]s?|acabe|acabe|lista|listo|ya\s+esta)\b/;

/**
 * Respuesta directa a "¿Ya terminaste X?": completar o dar más tiempo,
 * sin pasar por el parser de IA.
 */
async function settleOverrunAnswer(
  db: Db,
  userId: string,
  timezone: string,
  proposal: PendingProposal,
  raw: string
): Promise<string | null> {
  const clean = normalizeText(raw);
  const minutes = parseDurationText(raw);
  const answer = classifyShortAnswer(raw);

  // Completar.
  if (
    (OVERRUN_COMPLETE_RE.test(clean) && !/\b(mas|min|minutos?)\b/.test(clean)) ||
    answer === "yes"
  ) {
    await savePendingProposal(db, userId, null).catch(() => undefined);
    try {
      const task = await completeTask(db, userId, proposal.taskId);
      return `"${task.title}" completada. Bien ahí.`;
    } catch {
      return `Ya no puedo completar "${proposal.taskTitle}" (quizá cambió). Dime qué hacemos.`;
    }
  }

  // Más tiempo ("5 min", "5 min más", "pospón 15 minutos").
  if (minutes !== null) {
    let task: Task | null = null;
    try {
      task = await getTask(db, userId, proposal.taskId);
    } catch {
      task = null;
    }
    await savePendingProposal(db, userId, null).catch(() => undefined);

    if (!task) {
      return `Ya no encuentro "${proposal.taskTitle}".`;
    }
    if (task.status === "COMPLETED" || task.status === "CANCELLED") {
      return `"${task.title}" ya está cerrada.`;
    }
    return extendTaskReply(db, userId, timezone, task, minutes);
  }

  if (answer === "no") {
    return `¿Cuánto más tiempo necesitas para "${proposal.taskTitle}"? Di por ejemplo "10 min más".`;
  }

  // No parece respuesta al contexto: sigue el flujo normal.
  return null;
}

/** Aplica la ampliación y reprograma sus avisos (nuevo fin ⇒ nuevos avisos). */
async function applyExtension(
  db: Db,
  userId: string,
  taskId: string,
  title: string,
  newEndIso: string,
  timezone: string
): Promise<string> {
  await updateTask(db, userId, taskId, { scheduledEnd: new Date(newEndIso) });
  await resetScheduleNotifications(db, taskId);
  await rememberTask(db, userId, taskId);

  return `"${title}" ampliada — ahora acaba ${describeInstant(newEndIso, timezone)}. Te aviso al llegar al nuevo final.`;
}

/**
 * Da más minutos a una tarea en marcha. Si el nuevo fin invade la siguiente
 * tarea, pregunta antes: retrasar a las siguientes o acabar puntual.
 */
async function extendTaskReply(
  db: Db,
  userId: string,
  timezone: string,
  task: Task,
  minutes: number
): Promise<string> {
  const baseMs = Math.max(
    Date.now(),
    Date.parse(task.scheduledEnd ?? task.scheduledStart ?? new Date().toISOString())
  );
  const newEndMs = baseMs + minutes * 60_000;

  const next =
    (await listTasks(db, userId))
      .filter(
        (candidate) =>
          candidate.id !== task.id &&
          isActiveTask(candidate) &&
          candidate.scheduledStart &&
          Date.parse(candidate.scheduledStart) >= baseMs &&
          Date.parse(candidate.scheduledStart) < newEndMs
      )
      .sort((a, b) => a.scheduledStart!.localeCompare(b.scheduledStart!))[0] ?? null;

  const newEndIso = new Date(newEndMs).toISOString();

  if (next) {
    const deltaMinutes = Math.max(
      5,
      Math.ceil((newEndMs - Date.parse(next.scheduledStart!)) / 300_000) * 5
    );
    await savePendingProposal(db, userId, {
      taskId: task.id,
      taskTitle: task.title,
      startIso: newEndIso,
      reason: "extend_conflict",
      estimatedMinutes: minutes,
      startNow: false,
      conflictTaskId: next.id,
      deltaMinutes,
    });

    return `Con ${describeDuration(minutes)} más, "${task.title}" acabaría ${formatTimeIn(newEndIso, timezone)} y chocaría con "${next.title}" (${formatTimeIn(next.scheduledStart!, timezone)}).\n• "retrasa" → empujo "${next.title}" y siguientes\n• "puntual" → acabo justo a su hora`;
  }

  return applyExtension(db, userId, task.id, task.title, newEndIso, timezone);
}

async function settleExtendConflictAnswer(
  db: Db,
  userId: string,
  timezone: string,
  proposal: PendingProposal,
  raw: string
): Promise<string | null> {
  const clean = normalizeText(raw);

  if (/retras|desplaz|empuj|mueve/.test(clean)) {
    let shifted = 0;
    if (proposal.conflictTaskId && proposal.deltaMinutes) {
      const conflict = (await listTasks(db, userId)).find(
        (task) => task.id === proposal.conflictTaskId
      );
      const fromMs = conflict?.scheduledStart ? Date.parse(conflict.scheduledStart) : NaN;
      if (!Number.isNaN(fromMs)) {
        shifted = await shiftScheduledTasksFrom(
          db,
          userId,
          fromMs,
          proposal.deltaMinutes
        );
      }
    }

    const reply = await applyExtension(
      db,
      userId,
      proposal.taskId,
      proposal.taskTitle,
      proposal.startIso,
      timezone
    );
    return shifted > 0 ? `${reply} He retrasado ${shifted} tareas posteriores.` : reply;
  }

  if (/puntual|recorta|reduce|acort|justo/.test(clean)) {
    const conflict = (await listTasks(db, userId)).find(
      (task) => task.id === proposal.conflictTaskId
    );
    const capIso = conflict?.scheduledStart ?? proposal.startIso;
    return applyExtension(
      db,
      userId,
      proposal.taskId,
      proposal.taskTitle,
      capIso,
      timezone
    );
  }

  return null;
}

/**
 * Pipeline común de creación cuando ya hay título y duración:
 * coloca en hueco libre si falta hora y detecta solapamientos antes de
 * escribir nada en la base de datos.
 */
async function finalizeCreateFromDraft(
  db: Db,
  userId: string,
  timezone: string,
  draft: PendingProposal & { estimatedMinutes: number }
): Promise<string> {
  // Rutina fija: se crea una plantilla y sus ocurrencias de la semana.
  if (draft.recurrence) {
    return createRoutineFromDraft(db, userId, timezone, draft);
  }

  const settings = await getSettings(db, userId);

  let startIso = draft.startNow
    ? new Date().toISOString()
    : draft.startIso || "";

  // Sin hora concreta: hueco óptimo libre hoy.
  if (!startIso && !draft.startNow) {
    const slot = await findSlotToday(
      db,
      userId,
      settings.timezone,
      settings.eveningReviewTime,
      draft.estimatedMinutes,
      new Date()
    );

    if (slot) {
      startIso = slot;
    } else {
      await savePendingProposal(db, userId, {
        taskId: "",
        taskTitle: draft.taskTitle,
        startIso: "",
        reason: "ask_conflict",
        estimatedMinutes: draft.estimatedMinutes,
        startNow: false,
        conflictTaskId: null,
        deltaMinutes: null,
      });
      return `Hoy ya no cabe "${draft.taskTitle}" (${describeDuration(draft.estimatedMinutes)}). Di "mañana" para dejarla mañana a primera hora o "sin hora" para dejarla sin planificar.`;
    }
  }

  // Con hora concreta: ¿solapa con algo?
  if (startIso) {
    const overlap = await findFirstOverlap(
      db,
      userId,
      startIso,
      draft.estimatedMinutes
    );

    if (overlap) {
      const overlapStartMs = Date.parse(overlap.scheduledStart!);
      const endMs = Date.parse(startIso) + draft.estimatedMinutes * 60_000;
      const deltaMinutes = Math.max(5, Math.ceil((endMs - overlapStartMs) / 300_000) * 5);
      const fitMinutes = Math.floor((overlapStartMs - Date.parse(startIso)) / 60_000);

      await savePendingProposal(db, userId, {
        taskId: "",
        taskTitle: draft.taskTitle,
        startIso,
        reason: "ask_conflict",
        estimatedMinutes: draft.estimatedMinutes,
        startNow: draft.startNow ?? false,
        conflictTaskId: overlap.id,
        deltaMinutes,
      });

      const time = formatTimeIn(startIso, timezone);
      if (fitMinutes >= 5) {
        return `"${draft.taskTitle}" a las ${time} choca con "${overlap.title}" (${formatTimeIn(overlap.scheduledStart!, timezone)}). Opciones:\n• "retrasa" → la empujo a ella y a las siguientes ${deltaMinutes} min\n• "quita" → "${overlap.title}" se queda sin hora\n• "reduce" → "${draft.taskTitle}" dura ${fitMinutes} min y acaba justo al empezar ella`;
      }
      return `"${draft.taskTitle}" a las ${time} da justo con "${overlap.title}". Opciones:\n• "retrasa" → empujo "${overlap.title}" y siguientes ${deltaMinutes} min\n• "sin hora" → la dejo sin planificar`;
    }
  }

  return createTaskFromDraft(db, userId, timezone, { ...draft, startIso });
}

async function createTaskFromDraft(
  db: Db,
  userId: string,
  timezone: string,
  draft: PendingProposal & { estimatedMinutes: number }
): Promise<string> {
  const scheduledStart = draft.startIso || null;
  const scheduledEnd = scheduledStart
    ? new Date(Date.parse(scheduledStart) + draft.estimatedMinutes * 60_000).toISOString()
    : null;

  const task = await createTask(db, userId, {
    title: draft.taskTitle,
    status: draft.startNow ? "IN_PROGRESS" : "PENDING",
    priority: "MEDIUM",
    description: null,
    kind: draft.kind ?? "task",
    estimatedMinutes: draft.estimatedMinutes,
    scheduledStart: scheduledStart ? new Date(scheduledStart) : null,
    scheduledEnd: scheduledEnd ? new Date(scheduledEnd) : null,
    deadline: null,
    recurrence: null,
  });
  await rememberTask(db, userId, task.id);
  await savePendingProposal(db, userId, null).catch(() => undefined);

  const where = scheduledStart
    ? ` para ${describeInstant(task.scheduledStart, timezone)}`
    : "";
  return `Tarea "${task.title}" creada${where} — ${describeDuration(draft.estimatedMinutes)}.`;
}

/**
 * Rutina fija: plantilla periódica + ocurrencias de los próximos 7 días.
 * "dormir de 00:00 a 08:30 todos los días", "reunión 9:45-10:00 lun-vie".
 */
async function createRoutineFromDraft(
  db: Db,
  userId: string,
  timezone: string,
  draft: PendingProposal & { estimatedMinutes: number }
): Promise<string> {
  const startTime =
    draft.startIso && civilTimeIn(new Date(draft.startIso), timezone)
      ? civilTimeIn(new Date(draft.startIso), timezone)
      : "09:00";

  let recurrenceDays = draft.recurrenceDays ?? null;
  if (draft.recurrence === "DAILY") {
    recurrenceDays = null;
  } else if (!recurrenceDays || recurrenceDays.length === 0) {
    // Sin días concretos: el día de la hora indicada (o lunes si no hay).
    const weekdayLabel = draft.startIso
      ? new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: timezone }).format(
          new Date(draft.startIso)
        )
      : "Mon";
    recurrenceDays = [
      ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(weekdayLabel.slice(0, 3)) + 1,
    ];
  }

  const template = await createTemplate(db, userId, {
    title: draft.taskTitle,
    kind: draft.kind ?? "task",
    estimatedMinutes: draft.estimatedMinutes,
    priority: "MEDIUM",
    recurrence: draft.recurrence!,
    recurrenceDays,
    startTime,
  });

  const created = await materializeTemplates(db, userId, timezone);
  const frequency = await describeRoutineFrequency(template);

  return `Rutina "${template.title}" creada: ${frequency} a las ${template.startTime} (${describeDuration(template.estimatedMinutes)}). He generado ${created} ${created === 1 ? "ocurrencia" : "ocurrencias"} para los próximos días.`;
}

async function settleConflictAnswer(
  db: Db,
  userId: string,
  timezone: string,
  proposal: PendingProposal,
  raw: string
): Promise<string | null> {
  const clean = normalizeText(raw);
  const draft: PendingProposal & { estimatedMinutes: number } = {
    ...proposal,
    estimatedMinutes: proposal.estimatedMinutes ?? 60,
  };

  // Sin hueco hoy: opciones distintas ("mañana" / "sin hora").
  if (!proposal.startIso && !proposal.conflictTaskId) {
    if (/manana/.test(clean)) {
      const tomorrow = new Date();
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      const dayKey = civilDateKeyIn(tomorrow, timezone);
      return createTaskFromDraft(db, userId, timezone, {
        ...draft,
        startIso: localNaiveToUtcIso(`${dayKey}T09:00`, timezone),
        startNow: false,
      });
    }
    if (/sin hora|quit|descart|luego/.test(clean)) {
      return createTaskFromDraft(db, userId, timezone, { ...draft, startIso: "" });
    }
    return null;
  }

  if (/retras|desplaz|empuj|mueve/.test(clean)) {
    const created = await createTask(db, userId, {
      title: draft.taskTitle,
      status: draft.startNow ? "IN_PROGRESS" : "PENDING",
      priority: "MEDIUM",
      description: null,
      kind: draft.kind ?? "task",
      estimatedMinutes: draft.estimatedMinutes,
      scheduledStart: draft.startIso ? new Date(draft.startIso) : null,
      scheduledEnd: draft.startIso
        ? new Date(Date.parse(draft.startIso) + draft.estimatedMinutes * 60_000)
        : null,
      deadline: null,
      recurrence: null,
    });

    let shifted = 0;
    if (proposal.conflictTaskId && proposal.deltaMinutes) {
      const conflictTask = (await listTasks(db, userId)).find(
        (task) => task.id === proposal.conflictTaskId
      );
      const fromMs = Date.parse(conflictTask?.scheduledStart ?? proposal.startIso);
      shifted = await shiftScheduledTasksFrom(
        db,
        userId,
        fromMs,
        proposal.deltaMinutes,
        created.id
      );
    }

    await rememberTask(db, userId, created.id);
    await savePendingProposal(db, userId, null).catch(() => undefined);
    return `Tarea "${created.title}" creada${shifted > 0 ? `, he retrasado ${shifted} tareas posteriores` : ""}.`;
  }

  if (/sin hora|quit|fuera|descart/.test(clean)) {
    // El conflicto es con otra tarea existente: esa queda sin hora.
    if (proposal.conflictTaskId) {
      await updateTask(db, userId, proposal.conflictTaskId, {
        scheduledStart: null,
        scheduledEnd: null,
      });
    }
    const created = await createTaskFromDraft(db, userId, timezone, draft);
    const freed = proposal.conflictTaskId
      ? `\n"${(await listTasks(db, userId)).find((t) => t.id === proposal.conflictTaskId)?.title ?? "la otra"}" se quedó sin hora.`
      : "";
    return `${created}${freed}`;
  }

  if (/reduc|acort|ajust|menos/.test(clean) && proposal.conflictTaskId) {
    const conflict = (await listTasks(db, userId)).find(
      (task) => task.id === proposal.conflictTaskId
    );
    if (!conflict?.scheduledStart) {
      return createTaskFromDraft(db, userId, timezone, draft);
    }
    const fitMinutes = Math.floor(
      (Date.parse(conflict.scheduledStart) - Date.parse(proposal.startIso)) / 60_000
    );
    if (fitMinutes < 5) {
      return `No cabe ni reducida: "${conflict.title}" empieza justo. Di "retrasa" o "sin hora".`;
    }
    return createTaskFromDraft(db, userId, timezone, {
      ...draft,
      estimatedMinutes: fitMinutes,
    });
  }

  return null;
}

async function settlePendingProposal(
  db: Db,
  userId: string,
  proposal: PendingProposal,
  answer: "yes" | "no",
  timezone: string
): Promise<string> {
  await savePendingProposal(db, userId, null);

  if (answer === "no") {
    return proposal.reason === "confirm_create"
      ? "Vale, no la creo."
      : `Vale, "${proposal.taskTitle}" se queda como está. Dime qué hacemos: otra hora ("ponla a las 17"), mañana o cancelarla.`;
  }

  // Confirmación de creación: puede encadenar pregunta de duración.
  if (proposal.reason === "confirm_create") {
    if (!proposal.estimatedMinutes) {
      await savePendingProposal(db, userId, {
        taskId: "",
        taskTitle: proposal.taskTitle,
        startIso: "",
        reason: "ask_duration",
        estimatedMinutes: null,
        startNow: true,
      });
      return `¿Cuánto durará "${proposal.taskTitle}"? (p. ej. "30 min" o "1 hora")`;
    }
    return finalizeCreateFromDraft(db, userId, timezone, {
      ...proposal,
      estimatedMinutes: proposal.estimatedMinutes,
    });
  }

  try {
    const moved = await runTaskAction(db, userId, proposal.taskId, {
      action: "move",
      newStart: new Date(proposal.startIso),
    });
    await rememberTask(db, userId, moved.id);
    return `"${moved.title}" colocada ${describeInstant(moved.scheduledStart, timezone)}.`;
  } catch {
    return `Ya no encuentro la tarea "${proposal.taskTitle}". Seguramente se eliminó.`;
  }
}

async function extendTaskIntentReply(
  db: Db,
  userId: string,
  intent: Extract<Intent, { action: "extend_task" }>,
  timezone: string
): Promise<string> {
  const target = await resolveTargetTask(db, userId, intent.titleHint);
  if (!target) {
    return intent.titleHint && intent.titleHint.trim().length >= MIN_HINT_LENGTH
      ? `No encuentro ninguna tarea que coincida con "${intent.titleHint.trim()}". ${await activeTitlesLine(db, userId)}`
      : ASK_WHICH_ITEM;
  }
  await rememberTask(db, userId, target.id);
  return extendTaskReply(db, userId, timezone, target, intent.minutes);
}

async function reorganizeAfternoonReply(
  db: Db,
  userId: string,
  timezone: string
): Promise<string> {
  const now = new Date();
  const [tasks, settings] = await Promise.all([
    listTasks(db, userId),
    getSettings(db, userId),
  ]);

  const overdue = tasks
    .filter(
      (task) =>
        isActiveTask(task) &&
        task.scheduledEnd &&
        Date.parse(task.scheduledEnd) <= now.getTime()
    )
    .sort(
      (a, b) =>
        compareOptional(a.deadline, b.deadline) ||
        compareOptional(a.scheduledEnd, b.scheduledEnd)
    );

  if (overdue.length === 0) {
    return "No tienes nada atrasado que reorganizar. Vas al día.";
  }

  const first = overdue[0];
  const proposal = await buildRescheduleProposal({
    db,
    userId,
    timezone,
    eveningReviewTime: settings.eveningReviewTime,
    task: first,
    now,
    saveProposal: (value) => savePendingProposal(db, userId, value),
  });

  const extra =
    overdue.length > 1 ? ` (${overdue.length - 1} más en cola)` : "";

  return `"${first.title}" está atrasada${extra}. ${proposal}`;
}

async function handleStart(db: Db, chatId: number, text: string): Promise<string> {  const code = text.split(/\s+/)[1];

  if (!code) {
    return LINK_INSTRUCTIONS;
  }

  const result = await linkChatByCode(db, chatId, code);

  if (!result.linked) {
    return "Ese código no es válido o ya se ha usado. Genera uno nuevo en Configuración.";
  }

  return "Cuenta vinculada. Ya puedes hablarme: prueba con \"¿qué tengo hoy?\" o \"añade estudiar mañana a las 18 durante una hora\".";
}

async function executeIntent(
  db: Db,
  userId: string,
  intent: Intent,
  timezone: string
): Promise<string> {
  switch (intent.action) {
    case "create_task":
      return createTaskReply(db, userId, intent, timezone);
    case "create_event":
      return createEventReply(db, userId, intent, timezone);
    case "delete_task":
      return deleteItemReply(db, userId, intent.titleHint, intent.itemType);
    case "update_task":
      return updateItemReply(db, userId, intent, timezone);
    case "postpone_task":
      return postponeTaskReply(db, userId, intent.titleHint, intent.newStart, timezone);
    case "extend_task":
      return extendTaskIntentReply(db, userId, intent, timezone);
    case "reorganize_afternoon":
      return reorganizeAfternoonReply(db, userId, timezone);
    case "query_tasks":
      return queryTasksReply(db, userId, timezone, intent.day ?? null);
    case "query_priorities":
      return queryPrioritiesReply(db, userId, timezone);
    case "query_task":
      return queryTaskReply(db, userId, intent.titleHint, timezone);
    case "query_routines":
      return describeTemplates(await listActiveTemplates(db, userId));
    case "unknown":
      return UNKNOWN_TEXT;
  }
}

// ─── Crear ──────────────────────────────────────────────────────────────────

async function createTaskReply(
  db: Db,
  userId: string,
  intent: Extract<Intent, { action: "create_task" }>,
  timezone: string
): Promise<string> {
  // "Estoy viendo la f1 durante 1h": arranca ya, sin hora explícita.
  const startNow = intent.startNow === true;

  // Guardia anti-duplicados por typo ("mejorar aldred" ≈ "mejorar alfred").
  if (intent.forceCreate !== true) {
    const tasks = await listTasks(db, userId);
    const similar = findMostSimilarTask(tasks, intent.title);
    if (similar) {
      await rememberTask(db, userId, similar.task.id);

      if (startNow) {
        if (similar.task.status === "PENDING") {
          await runTaskAction(db, userId, similar.task.id, { action: "start" });
          return `Te referías a "${similar.task.title}" — puesta en marcha.`;
        }
        return `"${similar.task.title}" ya está en marcha.`;
      }

      return `Ya tienes una tarea muy parecida: "${similar.task.title}". Si de verdad quieres crear otra distinta, dilo como "nueva tarea: ${intent.title}".`;
    }
  }

  // Arranque implícito de una tarea desconocida ("me pongo con X"):
  // se confirma antes de registrarla; no se crea por sorpresa.
  if (startNow && intent.forceCreate !== true) {
    const nowIso = new Date().toISOString();
    await savePendingProposal(db, userId, {
      taskId: "",
      taskTitle: intent.title,
      startIso: nowIso,
      reason: "confirm_create",
    });
    return `No tengo ninguna tarea "${intent.title}". ¿La creo y la pongo en marcha ahora? Di "sí" o "no".`;
  }

  // Duración obligatoria: sin ella no se pueden calcular huecos ni solapes.
  if (!intent.estimatedMinutes) {
    const plannedStart = intent.scheduledStart
      ? localNaiveToUtcIso(intent.scheduledStart, timezone)
      : startNow
        ? new Date().toISOString()
        : "";
    await savePendingProposal(db, userId, {
      taskId: "",
      taskTitle: intent.title,
      startIso: plannedStart,
      reason: "ask_duration",
      estimatedMinutes: null,
      startNow,
      kind: intent.kind ?? "task",
      recurrence: intent.recurrence ?? null,
      recurrenceDays: intent.recurrenceDays ?? null,
    });
    return `¿Cuánto durará "${intent.title}"? (p. ej. "30 min" o "1 hora")`;
  }

  // Con duración conocida: rutina fija o tarea puntual con hueco/solapes.
  return finalizeCreateFromDraft(db, userId, timezone, {
    taskId: "",
    taskTitle: intent.title,
    startIso: intent.scheduledStart
      ? localNaiveToUtcIso(intent.scheduledStart, timezone)
      : startNow
        ? new Date().toISOString()
        : "",
    reason: "manual",
    estimatedMinutes: intent.estimatedMinutes,
    startNow,
    kind: intent.kind ?? "task",
    recurrence: intent.recurrence ?? null,
    recurrenceDays: intent.recurrenceDays ?? null,
  });
}

async function createEventReply(
  db: Db,
  userId: string,
  intent: Extract<Intent, { action: "create_event" }>,
  timezone: string
): Promise<string> {
  const startAt = localNaiveToUtcIso(intent.startAt, timezone);
  const endAt = intent.endAt
    ? localNaiveToUtcIso(intent.endAt, timezone)
    : new Date(new Date(startAt).getTime() + 60 * 60_000).toISOString();

  const event = await createEvent(db, userId, {
    title: intent.title,
    startAt: new Date(startAt),
    endAt: new Date(endAt),
    location: intent.location ?? null,
    reminderMinutes: intent.reminderMinutes ?? 10,
  });

  return `Evento "${event.title}" creado para ${describeInstant(event.startAt, timezone)}.`;
}

// ─── Eliminar ───────────────────────────────────────────────────────────────

async function deleteItemReply(
  db: Db,
  userId: string,
  hint: string | null | undefined,
  itemType: "task" | "event"
): Promise<string> {
  const cleanHint = hint?.trim() ?? "";
  if (cleanHint.length < MIN_HINT_LENGTH) {
    return ASK_WHICH_ITEM;
  }

  if (itemType !== "event") {
    const task = await findTaskByHint(db, userId, cleanHint);
    if (task) {
      await deleteTask(db, userId, task.id);
      return `Eliminada la tarea: ${task.title}`;
    }
    if (itemType === "task") {
      return `No encuentro ninguna tarea que coincida con "${cleanHint}". ${await activeTitlesLine(db, userId)}`;
    }
  }

  const event = await findEventByHint(db, userId, cleanHint);
  if (event) {
    await cancelEvent(db, userId, event.id);
    return `Eliminado el evento: ${event.title}`;
  }

  return `No encuentro nada que coincida con "${cleanHint}".`;
}

// ─── Modificar ──────────────────────────────────────────────────────────────

async function updateItemReply(
  db: Db,
  userId: string,
  intent: Extract<Intent, { action: "update_task" }>,
  timezone: string
): Promise<string> {
  if (intent.itemType === "event") {
    return updateEventReply(db, userId, intent);
  }

  const current = await resolveTargetTask(db, userId, intent.titleHint);
  if (!current) {
    return intent.titleHint && intent.titleHint.trim().length >= MIN_HINT_LENGTH
      ? `No encuentro ninguna tarea que coincida con "${intent.titleHint.trim()}". ${await activeTitlesLine(db, userId)}`
      : ASK_WHICH_ITEM;
  }
  await rememberTask(db, userId, current.id);

  let updated = current;
  const changes: string[] = [];

  // Cambios de estado con sus efectos especiales (timestamps, notificaciones…).
  if (intent.status && intent.status !== current.status) {
    if (intent.status === "COMPLETED") {
      updated = await runTaskAction(db, userId, updated.id, { action: "complete" });
      changes.push("completada");
    } else if (intent.status === "CANCELLED") {
      updated = await runTaskAction(db, userId, updated.id, { action: "cancel" });
      changes.push("cancelada");
    } else if (intent.status === "IN_PROGRESS") {
      updated = await runTaskAction(db, userId, updated.id, { action: "start" });
      changes.push("en progreso");
    }
  }

  // Reprogramar conservando la duración.
  if (intent.scheduledStart) {
    const newStart = localNaiveToUtcIso(intent.scheduledStart, timezone);
    const newEnd = intent.scheduledEnd
      ? localNaiveToUtcIso(intent.scheduledEnd, timezone)
      : undefined;
    updated = await moveTask(db, userId, updated.id, {
      action: "move",
      newStart: new Date(newStart),
      newEnd: newEnd ? new Date(newEnd) : undefined,
    });
    changes.push(`nueva hora ${describeInstant(updated.scheduledStart, timezone)}`);
  } else if (intent.scheduledEnd) {
    changes.push("nueva hora de fin");
  }

  // Resto de campos.
  const patch: Parameters<typeof updateTask>[3] = {};
  if (intent.newTitle != null) {
    patch.title = intent.newTitle;
    changes.push(`ahora se llama "${intent.newTitle}"`);
  }
  if (intent.priority != null) {
    patch.priority = intent.priority;
    changes.push(`prioridad ${PRIORITY_LABELS[intent.priority]}`);
  }
  if (intent.estimatedMinutes != null) {
    patch.estimatedMinutes = intent.estimatedMinutes;
    changes.push(`duración ${describeDuration(intent.estimatedMinutes)}`);
  }
  if (intent.deadline !== undefined) {
    patch.deadline = intent.deadline
      ? new Date(localNaiveToUtcIso(intent.deadline, timezone))
      : null;
    changes.push(
      patch.deadline
        ? `límite ${describeInstant(patch.deadline.toISOString(), timezone)}`
        : "sin fecha límite"
    );
  }
  if (intent.scheduledEnd) {
    patch.scheduledEnd = new Date(localNaiveToUtcIso(intent.scheduledEnd, timezone));
  }
  if (intent.status === "PENDING" && current.status !== "PENDING") {
    patch.status = "PENDING";
    changes.push("pendiente otra vez");
  }

  if (Object.keys(patch).length > 0) {
    updated = await updateTask(db, userId, updated.id, patch);
  }

  if (changes.length === 0) {
    return `"${updated.title}" ya estaba así, no he cambiado nada.`;
  }

  return `"${updated.title}" actualizada: ${changes.join(", ")}.`;
}

async function updateEventReply(
  db: Db,
  userId: string,
  intent: Extract<Intent, { action: "update_task" }>
): Promise<string> {
  const event = await findEventByHint(db, userId, intent.titleHint ?? "");
  if (!event) {
    return `No encuentro ningún evento que coincida con "${intent.titleHint}".`;
  }

  if (intent.status === "CANCELLED") {
    await cancelEvent(db, userId, event.id);
    return `Cancelado el evento: ${event.title}`;
  }

  return "Por ahora solo puedo cancelar eventos desde Telegram. Lo demás desde el dashboard.";
}

async function postponeTaskReply(
  db: Db,
  userId: string,
  hint: string | null | undefined,
  newStart: string,
  timezone: string
): Promise<string> {
  const task = await resolveTargetTask(db, userId, hint);
  if (!task) {
    return hint && hint.trim().length >= MIN_HINT_LENGTH
      ? `No encuentro ninguna tarea que coincida con "${hint.trim()}". ${await activeTitlesLine(db, userId)}`
      : ASK_WHICH_ITEM;
  }
  await rememberTask(db, userId, task.id);

  // Si dan solo la fecha ("pásalo al viernes"), conservamos la hora actual.
  let startNaive = newStart;
  if (!startNaive.includes("T")) {
    const reference = task.scheduledStart ?? `${startNaive}T09:00`;
    const time = civilTimeIn(new Date(reference), timezone);
    startNaive = `${startNaive}T${time}`;
  }

  const updated = await runTaskAction(db, userId, task.id, {
    action: "postpone",
    newStart: new Date(localNaiveToUtcIso(startNaive, timezone)),
  });

  return `"${updated.title}" aplazada para ${describeInstant(updated.scheduledStart, timezone)}.`;
}

// ─── Consultas ──────────────────────────────────────────────────────────────

// ─── Tablero del día ────────────────────────────────────────────────────────

const BOARD_SEPARATOR = "────────────────────────────────";
const BOARD_TITLE_WIDTH = 26;

interface BoardRow {
  startAt: string;
  icon: string;
  title: string;
  statusLabel: string;
  minutes: number | null;
}

function boardIcon(task: Task): string {
  if (task.kind === "break") return "☕";
  if (task.status === "COMPLETED") return "✓";
  if (task.status === "IN_PROGRESS") return "●";
  if (task.status === "AWAITING_VERIFICATION") return "?";
  return "○";
}

function boardStatus(task: Task): string {
  const base =
    task.kind === "break"
      ? "DESCANSO"
      : STATUS_LABELS[task.status].toUpperCase();
  return task.estimatedMinutes
    ? `${base} · ${describeDuration(task.estimatedMinutes)}`
    : base;
}

function boardTitle(title: string): string {
  return title.length > BOARD_TITLE_WIDTH
    ? `${title.slice(0, BOARD_TITLE_WIDTH - 1)}…`
    : title.padEnd(BOARD_TITLE_WIDTH);
}

async function renderDayBoard(
  db: Db,
  userId: string,
  timezone: string,
  dayKey: string,
  isToday: boolean
): Promise<string> {
  const reference = new Date(`${dayKey}T12:00:00Z`);
  const range = dayRangeInTz(reference, timezone);
  const fromMs = Date.parse(range.from);
  const toMs = Date.parse(range.to);

  const [tasks, events] = await Promise.all([
    listTasks(db, userId),
    listEvents(db, userId, { from: new Date(fromMs), to: new Date(toMs) }),
  ]);

  const rows: BoardRow[] = [];

  for (const task of tasks) {
    if (!task.scheduledStart || task.status === "CANCELLED") continue;
    const startMs = Date.parse(task.scheduledStart);
    if (startMs < fromMs || startMs >= toMs) continue;
    rows.push({
      startAt: task.scheduledStart,
      icon: boardIcon(task),
      title: task.title,
      statusLabel: boardStatus(task),
      minutes: task.estimatedMinutes,
    });
  }

  for (const event of events) {
    if (event.status !== "CONFIRMED") continue;
    rows.push({
      startAt: event.startAt,
      icon: "─",
      title: event.title,
      statusLabel: "",
      minutes: null,
    });
  }

  rows.sort((a, b) => a.startAt.localeCompare(b.startAt));

  // Las tareas sin hora solo se muestran en la vista de hoy.
  const unscheduled = isToday
    ? tasks.filter((task) => isActiveTask(task) && !task.scheduledStart)
    : [];

  if (rows.length === 0 && unscheduled.length === 0) {
    return isToday
      ? "Hoy no tienes nada planificado."
      : `El ${describeDay(dayKey, timezone)} no tienes nada planificado.`;
  }

  const weekday = new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    timeZone: timezone,
  }).format(reference);
  const dayNumber = new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    timeZone: timezone,
  }).format(reference);

  const lines: string[] = [];
  lines.push(
    isToday
      ? `HOY · ${weekday.toUpperCase()} ${dayNumber}`
      : `${weekday.toUpperCase()} ${dayNumber}`
  );

  for (const row of rows) {
    lines.push(
      `${formatTimeIn(row.startAt, timezone)}  ${row.icon} ${boardTitle(row.title)}  ${row.statusLabel}`.trimEnd()
    );
  }

  if (unscheduled.length > 0) {
    lines.push(BOARD_SEPARATOR);
    lines.push("");
    lines.push("SIN PLANIFICAR");
    for (const task of unscheduled) {
      lines.push(`${boardIcon(task)} ${boardTitle(task.title)}  ${boardStatus(task)}`.trimEnd());
    }
  }

  return lines.join("\n");
}

async function queryTasksReply(
  db: Db,
  userId: string,
  timezone: string,
  day: string | null
): Promise<string> {
  const now = new Date();
  const todayKey = civilDateKeyIn(now, timezone);
  const isToday = !day || day === todayKey;

  return renderDayBoard(db, userId, timezone, isToday ? todayKey : day, isToday);
}


async function queryPrioritiesReply(
  db: Db,
  userId: string,
  timezone: string
): Promise<string> {
  const now = new Date();
  const [allTasks, events] = await Promise.all([
    listTasks(db, userId),
    todaysEvents(db, userId, timezone),
  ]);

  const active = allTasks.filter(isActiveTask);

  if (active.length === 0) {
    return "No tienes ninguna tarea pendiente. Buen momento para adelantar trabajo o descansar.";
  }

  const hoy = computeHoyState(allTasks, events, now);
  const ranked = [...active].sort(byPriority);

  // "En progreso" real = marcada IN_PROGRESS. Si solo hay una ventana
  // planificada activa pero nadie la empezó, se dice con claridad.
  const workingOn: Task | null =
    allTasks.find((task) => task.status === "IN_PROGRESS") ?? null;

  const plannedNow: Task | null =
    workingOn ?? hoy.current?.task ?? null;
  const minutesLeftNow = (() => {
    if (!workingOn) return 0;
    if (hoy.current && hoy.current.task.id === workingOn.id) {
      return Math.max(0, Math.round(hoy.current.minutesLeft));
    }
    return workingOn.estimatedMinutes ?? 0;
  })();

  const lines: string[] = [];

  if (workingOn) {
    if (minutesLeftNow > 0) {
      lines.push(`Ahora mismo estás con: ${workingOn.title} (te quedan ${describeDuration(minutesLeftNow)})`);
    } else {
      lines.push(`Ahora mismo estás con: ${workingOn.title}`);
    }
  } else if (plannedNow) {
    lines.push(`Según el plan te toca: ${plannedNow.title}, pero no la has empezado. Di "ponla en progreso" para arrancar.`);
  } else {
    lines.push("Ahora mismo no estás con ninguna tarea.");
  }
  lines.push("");

  const rest = ranked.filter((task) => task.id !== workingOn?.id).slice(0, 4);
  const nextLabel = workingOn ? "Después:" : "Te toca:";
  if (rest.length > 0) {
    lines.push(nextLabel);
    for (const task of rest) {
      lines.push(`• ${task.title}${prioritySuffix(task, timezone)}`);
    }
  } else if (workingOn) {
    lines.push("Y nada más después.");
  }

  return lines.join("\n");
}

async function queryTaskReply(
  db: Db,
  userId: string,
  hint: string | null | undefined,
  timezone: string
): Promise<string> {
  const task = await resolveTargetTask(db, userId, hint);

  if (!task) {
    return hint && hint.trim().length >= MIN_HINT_LENGTH
      ? `No encuentro ninguna tarea que coincida con "${hint.trim()}". ${await activeTitlesLine(db, userId)}`
      : "¿De qué tarea quieres información? Dime su título aproximado.";
  }
  await rememberTask(db, userId, task.id);
  const lines: string[] = [`"${task.title}"`];

  const meta: string[] = [];
  meta.push(`estado: ${STATUS_LABELS[task.status]}`);
  meta.push(`prioridad: ${PRIORITY_LABELS[task.priority]}`);
  if (task.estimatedMinutes) {
    meta.push(`duración: ${describeDuration(task.estimatedMinutes)}`);
  }
  lines.push(meta.join(" · "));

  if (task.scheduledStart) {
    lines.push(`Planificada ${describeInstant(task.scheduledStart, timezone)}`);
  } else {
    lines.push("Sin hora planificada");
  }

  if (task.deadline) {
    lines.push(`Límite: ${describeInstant(task.deadline, timezone)}`);
  }

  if (task.recurrence) {
    lines.push(`Se repite ${RECURRENCE_LABELS[task.recurrence]}`);
  }

  return lines.join("\n");
}

// ─── Búsqueda tolerante por título ─────────────────────────────────────────

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

const ASK_WHICH_ITEM = "¿A qué tarea te refieres? Dime su título aproximado.";

const MIN_HINT_LENGTH = 2;

function isActiveTask(task: Task): boolean {
  return task.status === "PENDING" || task.status === "IN_PROGRESS";
}

const HINT_STOPWORDS = new Set([
  "de", "del", "la", "el", "los", "las", "un", "una", "y", "o",
  "a", "al", "para", "mi", "tu", "su", "tarea", "evento",
]);

/** Palabras con significado del hint: sin stopwords; admite cortas tipo "f1". */
function meaningfulTokens(needle: string): string[] {
  return needle
    .split(/\s+/)
    .filter((word) => word.length > 0 && !HINT_STOPWORDS.has(word));
}

function filterMatches<T extends { title: string }>(items: T[], hint: string): T[] {
  const needle = normalizeText(hint.trim());
  if (!needle) return [];

  const full = items.filter((item) => normalizeText(item.title).includes(needle));
  if (full.length > 0) {
    return full;
  }

  // Frase completa sin stopwords ("de f1" → "f1").
  const tokens = meaningfulTokens(needle);
  const joined = tokens.join(" ");
  if (joined && joined !== needle) {
    const phrase = items.filter((item) => normalizeText(item.title).includes(joined));
    if (phrase.length > 0) {
      return phrase;
    }
  }

  // Token a token: palabras de 3+ letras o cortas con números ("f1").
  for (const word of tokens.filter((w) => w.length >= 3 || /\d/.test(w))) {
    const partial = items.filter((item) => normalizeText(item.title).includes(word));
    if (partial.length > 0) {
      return partial;
    }
  }

  return [];
}

async function activeTitlesLine(db: Db, userId: string): Promise<string> {
  const tasks = await listTasks(db, userId);
  const active = tasks
    .filter((task) => isActiveTask(task))
    .slice(0, 5)
    .map((task) => `"${task.title}"`);

  return active.length > 0 ? `Tareas activas: ${active.join(", ")}.` : "No tienes tareas activas.";
}

async function findTaskByHint(db: Db, userId: string, hint: string): Promise<Task | null> {
  const tasks = await listTasks(db, userId);
  const matches = filterMatches(tasks, hint);
  // Si hay varias coincidencias, preferimos una tarea aún activa.
  const active = matches.filter(isActiveTask);
  return (active[0] ?? matches[0]) ?? null;
}

// Resuelve la tarea objetivo de una acción:
// 1) por título (hint), 2) la última de la que se habló, 3) si solo hay una activa, esa.
async function resolveTargetTask(
  db: Db,
  userId: string,
  hint: string | null | undefined
): Promise<Task | null> {
  const cleanHint = hint?.trim() ?? "";
  if (cleanHint.length >= MIN_HINT_LENGTH) {
    return findTaskByHint(db, userId, cleanHint);
  }

  const all = await listTasks(db, userId);

  const { lastTaskId } = await getSettings(db, userId);
  if (lastTaskId) {
    const remembered = all.find((task) => task.id === lastTaskId);
    if (remembered) {
      return remembered;
    }
  }

  const active = all.filter(isActiveTask);
  return active.length === 1 ? active[0] : null;
}

async function rememberTask(db: Db, userId: string, taskId: string): Promise<void> {
  try {
    await saveLastTask(db, userId, taskId);
  } catch (cause) {
    console.error("no pude guardar la última tarea:", cause);
  }
}

async function findEventByHint(db: Db, userId: string, hint: string): Promise<Event | null> {
  const events = await listEvents(db, userId, {
    from: new Date(Date.now() - 365 * 24 * 3600_000),
    to: new Date(Date.now() + 365 * 24 * 3600_000),
  });

  const confirmed = events.filter((event) => event.status === "CONFIRMED");
  const matches = filterMatches(confirmed, hint);
  return (
    matches.sort((a, b) => a.startAt.localeCompare(b.startAt))[0] ?? null
  );
}

function byPriority(a: Task, b: Task): number {
  const weight: Record<TaskPriority, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
  const byWeight = weight[a.priority] - weight[b.priority];
  if (byWeight !== 0) return byWeight;

  const byDeadline = compareOptional(a.deadline, b.deadline);
  if (byDeadline !== 0) return byDeadline;

  return compareOptional(a.scheduledStart, b.scheduledStart);
}

function compareOptional(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.localeCompare(b);
}

// ─── Utilidades de formato ─────────────────────────────────────────────────

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  HIGH: "alta",
  MEDIUM: "media",
  LOW: "baja",
};

const STATUS_LABELS: Record<TaskStatus, string> = {
  PENDING: "pendiente",
  IN_PROGRESS: "en progreso",
  AWAITING_VERIFICATION: "por verificar",
  COMPLETED: "completada",
  CANCELLED: "cancelada",
};

const RECURRENCE_LABELS: Record<NonNullable<Task["recurrence"]>, string> = {
  DAILY: "cada día",
  WEEKLY: "cada semana",
  MONTHLY: "cada mes",
};

function prioritySuffix(task: Task, timezone: string): string {
  const bits: string[] = [];
  if (task.priority !== "MEDIUM") {
    bits.push(PRIORITY_LABELS[task.priority]);
  }
  if (task.deadline) {
    bits.push(`límite ${formatTimeIn(task.deadline, timezone)}`);
  }
  return bits.length > 0 ? ` (${bits.join(", ")})` : "";
}

function todaysEvents(db: Db, userId: string, timezone: string): Promise<Event[]> {
  const { from, to } = dayRangeInTz(new Date(), timezone);
  return listEvents(db, userId, { from: new Date(from), to: new Date(to) });
}

function describeDay(day: string, timezone: string): string {
  const date = new Date(`${day}T12:00:00Z`);
  const formatted = new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: timezone,
  }).format(date);
  return formatted;
}

function describeInstant(iso: string | null, timezone: string): string {
  if (!iso) return "sin hora";
  const date = new Date(iso);
  const formatted = new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone,
  }).format(date);
  return `el ${formatted}`;
}

function formatTimeIn(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone,
  }).format(new Date(iso));
}


