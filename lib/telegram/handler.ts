import { computeHoyState } from "@/lib/dashboard/hoy";
import {
  cancelEvent,
  createEvent,
  listEvents,
} from "@/lib/events/service";
import { createTask, listTasks, runTaskAction } from "@/lib/tasks/service";
import { containerIds, groupWithSubtasks } from "@/lib/tasks/tree";
import { getSettings } from "@/lib/settings/service";
import { parseIntoIntent } from "@/lib/ai/parser";
import type { Intent } from "@/lib/telegram/intents";
import {
  getLinkedUserId,
  linkChatByCode,
} from "@/lib/telegram/linking";
import type { InlineKeyboard } from "@/lib/telegram/api";
import { buildReplanProposal, type ReplanProposal } from "@/lib/replan/plan";
import {
  applyProposalMoves,
  deleteProposal,
  getProposal,
  saveProposal,
} from "@/lib/replan/service";
import { suggestDayPlan } from "@/lib/planning/ai";
import type { PlanCandidate, PlanEventBlock } from "@/lib/planning/schema";
import { validatePlanSlots } from "@/lib/planning/validate";
import { civilDateKeyIn, dayRangeInTz, keepTimeOnDay, localNaiveToUtcIso } from "@/lib/utils/date";
import { describeDuration } from "@/lib/utils/duration";
import { suggestDuration } from "@/lib/stats/learned-duration";
import type { Db } from "@/lib/supabase/types";
import type { Event, Task } from "@/lib/types";

const HELP_TEXT = `Puedes decirme cosas como:

• "Añade estudiar mañana a las 18 durante una hora"
• "Crea la tarea estudiar con subtareas mates a las 11 y lógica a las 13, dos horas cada una"
• "Ponme reunión con Carlos mañana a las 12 y avísame 10 minutos antes"
• "Ponme el dentista el viernes a las 9, avísame 30 minutos antes y no me avises al empezar"
• "¿Qué tengo hoy?"
• "Muéstrame mis tareas pendientes"
• "Dime todas las tareas"
• "¿Qué debería estar haciendo?"
• "Reorganiza mi tarde"
• "Organízame mañana"
• "He terminado el informe"
• "Mueve el gimnasio a las 19"
• "Pospón el informe 30 minutos"
• "Cancela la reunión con Carlos"`;

/**
 * Respuesta del bot: texto simple o texto + teclado inline (p. ej.
 * [Aceptar]/[Modificar] en la replanificación).
 */
export type TelegramReply =
  | string
  | { text: string; keyboard?: InlineKeyboard };

const LINK_INSTRUCTIONS = `Hola. Para usar Alfred necesito vincular esta cuenta con tu dashboard.

1. Entra en Configuración del dashboard
2. Genera un código de vinculación
3. Envíame: /start TU_CODIGO`;

export async function handleTelegramMessage(
  db: Db,
  chatId: number,
  text: string
): Promise<TelegramReply> {
  const trimmed = text.trim();

  if (trimmed.startsWith("/start")) {
    return handleStart(db, chatId, trimmed);
  }
  if (trimmed.startsWith("/help")) {
    return HELP_TEXT;
  }

  const userId = await getLinkedUserId(db, chatId);
  if (!userId) {
    return LINK_INSTRUCTIONS;
  }

  const settings = await getSettings(db, userId);
  const now = new Date();

  let intent: Intent;
  try {
    intent = await parseIntoIntent(trimmed, {
      nowIso: now.toISOString(),
      timezone: settings.timezone,
    });
  } catch (cause) {
    console.error("parser error:", cause);
    return "No he entendido el mensaje. Prueba con /help para ver ejemplos.";
  }

  try {
    return await executeIntent(db, userId, chatId, intent, settings.timezone);
  } catch (cause) {
    console.error("intent error:", cause);
    return cause instanceof Error && cause.message
      ? `⚠️ ${cause.message}`
      : "⚠️ No he podido hacer eso. Inténtalo de nuevo.";
  }
}

/**
 * Gestiona los callbacks de los botones inline (p. ej. [Aceptar] /
 * [Modificar] de la replanificación §23). data tiene formato "kind:id".
 */
export async function handleTelegramCallback(
  db: Db,
  chatId: number,
  data: string
): Promise<TelegramReply> {
  const userId = await getLinkedUserId(db, chatId);
  if (!userId) {
    return LINK_INSTRUCTIONS;
  }

  const [kind, proposalId] = data.split(":");

  if ((kind !== "replan_accept" && kind !== "replan_edit") || !proposalId) {
    return "No entiendo esa acción.";
  }

  const proposal = await getProposal(db, proposalId, String(chatId));

  if (kind === "replan_edit") {
    await deleteProposal(db, proposal.id);
    return 'Vale, he descartado la propuesta. Puedes ajustarlo a mano: por ejemplo, "mueve el gimnasio a las 19".';
  }

  const applied = await applyProposalMoves(
    db,
    proposal.userId,
    proposal.payload.moves
  );
  await deleteProposal(db, proposal.id);

  if (applied.length === 0) {
    return "No había cambios que aplicar.";
  }

  return `✅ Plan aplicado: ${applied.length} ${applied.length === 1 ? "tarea reprogramada" : "tareas reprogramadas"}.`;
}

async function handleStart(db: Db, chatId: number, text: string): Promise<string> {
  const code = text.split(/\s+/)[1];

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
  chatId: number,
  intent: Intent,
  timezone: string
): Promise<TelegramReply> {
  switch (intent.action) {
    case "create_task":
      return createTaskReply(db, userId, intent, timezone);
    case "create_task_with_subtasks":
      return createTaskWithSubtasksReply(db, userId, intent, timezone);
    case "create_event":
      return createEventReply(db, userId, intent, timezone);
    case "query_today":
      return queryTodayReply(db, userId, timezone);
    case "query_pending":
      return queryPendingReply(db, userId, timezone);
    case "query_all_tasks":
      return queryAllTasksReply(db, userId, timezone);
    case "query_current":
      return queryCurrentReply(db, userId, timezone);
    case "replan_day":
      return replanDayReply(db, userId, chatId, timezone);
    case "plan_day":
      return planDayReply(
        db,
        userId,
        chatId,
        intent.date ? intent.date.split("T")[0] : null,
        timezone
      );
    case "complete_task":
      return completeTaskReply(db, userId, intent.titleHint);
    case "move_task":
      return moveTaskReply(db, userId, intent, timezone);
    case "postpone_task":
      return postponeTaskReply(
        db,
        userId,
        intent.titleHint,
        intent.minutes ?? 30,
        timezone
      );
    case "cancel_item":
      return cancelItemReply(db, userId, intent.titleHint, intent.itemType);
  }
}

async function createTaskReply(
  db: Db,
  userId: string,
  intent: Extract<Intent, { action: "create_task" }>,
  timezone: string
): Promise<string> {
  const scheduledStart = intent.scheduledStart
    ? localNaiveToUtcIso(intent.scheduledStart, timezone)
    : null;

  const scheduledEnd =
    scheduledStart && intent.estimatedMinutes
      ? new Date(
          new Date(scheduledStart).getTime() + intent.estimatedMinutes * 60_000
        ).toISOString()
      : null;

  // Aprendizaje de tiempos (§30): si el historial muestra que en tareas
  // así se tarda apreciablemente más o menos de lo estimado, lo decimos.
  const history = await listTasks(db, userId);
  const suggestion = suggestDuration(intent.title, history);

  const task = await createTask(db, userId, {
    title: intent.title,
    status: "PENDING",
    priority: "MEDIUM",
    estimatedMinutes: intent.estimatedMinutes ?? null,
    scheduledStart: scheduledStart ? new Date(scheduledStart) : null,
    scheduledEnd: scheduledEnd ? new Date(scheduledEnd) : null,
    reminderMinutes: intent.reminderMinutes ?? null,
    remindAtStart: intent.remindAtStart ?? true,
  });

  const when = task.scheduledStart ? ` para el ${describeInstant(task.scheduledStart, timezone)}` : "";
  const plan =
    task.scheduledStart
      ? ` ${describeReminderPlan(intent.reminderMinutes, intent.remindAtStart)}`
      : "";
  const learned = suggestion
    ? `\n\nℹ️ En tareas así sueles tardar unos ${suggestion.suggestedMinutes} min (suele estimarse en ${suggestion.estimatedMinutes}).`
    : "";
  return `Tarea "${task.title}" creada${when}.${plan}${learned}`;
}

/**
 * Describe los avisos tal y como quedan configurados: minutos antes del
 * inicio (por defecto 10) y si suena también al llegar la hora (por
 * defecto sí).
 */
function describeReminderPlan(
  reminderMinutes: number | null | undefined,
  remindAtStart: boolean | null | undefined
): string {
  const before = reminderMinutes ?? 10;
  const parts: string[] = [];
  if (before > 0) {
    parts.push(`te aviso ${describeDuration(before)} antes`);
  }
  if (remindAtStart ?? true) {
    parts.push("te aviso al empezar");
  }
  if (parts.length === 0) {
    return "Sin avisos.";
  }
  const text = parts.join(", ");
  return `(${text.charAt(0).toUpperCase()}${text.slice(1)}.)`;
}

/**
 * Tarea contenedora con subtareas ("crea la tarea estudiar con subtareas
 * mates a las 11 y lógica a las 13"). El padre hereda la ventana que cubre
 * a sus hijas; cada hija es un bloque schedulable independiente.
 */
async function createTaskWithSubtasksReply(
  db: Db,
  userId: string,
  intent: Extract<Intent, { action: "create_task_with_subtasks" }>,
  timezone: string
): Promise<string> {
  const blocks = intent.subtasks.map((subtask) => {
    const startIso = subtask.scheduledStart
      ? localNaiveToUtcIso(subtask.scheduledStart, timezone)
      : null;
    const endIso =
      startIso && subtask.estimatedMinutes
        ? new Date(
            new Date(startIso).getTime() + subtask.estimatedMinutes * 60_000
          ).toISOString()
        : null;
    return {
      title: subtask.title,
      estimatedMinutes: subtask.estimatedMinutes ?? null,
      reminderMinutes: subtask.reminderMinutes ?? null,
      remindAtStart: subtask.remindAtStart,
      startIso,
      endIso,
    };
  });

  const starts = blocks
    .map((block) => block.startIso)
    .filter((iso): iso is string => iso !== null)
    .sort();
  const ends = blocks
    .map((block) => block.endIso)
    .filter((iso): iso is string => iso !== null)
    .sort();

  const parent = await createTask(db, userId, {
    title: intent.title,
    status: "PENDING",
    priority: "MEDIUM",
    scheduledStart: starts.length > 0 ? new Date(starts[0]) : null,
    scheduledEnd: ends.length > 0 ? new Date(ends[ends.length - 1]) : null,
  });

  for (const block of blocks) {
    await createTask(db, userId, {
      title: block.title,
      status: "PENDING",
      priority: "MEDIUM",
      estimatedMinutes: block.estimatedMinutes,
      scheduledStart: block.startIso ? new Date(block.startIso) : null,
      scheduledEnd: block.endIso ? new Date(block.endIso) : null,
      parentTaskId: parent.id,
      reminderMinutes: block.reminderMinutes,
      remindAtStart: block.remindAtStart ?? true,
    });
  }

  const lines = [
    `Tarea "${parent.title}" creada con ${blocks.length} subtarea${blocks.length === 1 ? "" : "s"}:`,
  ];
  for (const block of blocks) {
    lines.push(`• ${describeSubtaskBlock(block, timezone)}`);
  }

  // Si el usuario configuró avisos en las subtareas, lo confirmamos una
  // sola vez (se aplica a todas por igual).
  const withPrefs = intent.subtasks.filter(
    (subtask) => subtask.reminderMinutes != null || subtask.remindAtStart != null
  );
  if (withPrefs.length > 0) {
    lines.push(
      "",
      describeReminderPlan(
        withPrefs[0].reminderMinutes,
        withPrefs[0].remindAtStart
      ).replace(/^\(|\)$/g, "") + "."
    );
  }

  return lines.join("\n");
}

function describeSubtaskBlock(
  block: { title: string; startIso: string | null; endIso: string | null },
  timezone: string
): string {
  if (!block.startIso) {
    return `${block.title} — sin hora`;
  }
  const end = block.endIso ? ` → ${formatTimeIn(block.endIso, timezone)}` : "";
  return `${block.title} — ${describeCompact(block.startIso, timezone)}${end}`;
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
    remindAtStart: intent.remindAtStart ?? true,
  });

  return `Evento "${event.title}" creado para ${describeInstant(event.startAt, timezone)}. ${describeReminderPlan(intent.reminderMinutes, intent.remindAtStart)}`;
}

async function queryTodayReply(
  db: Db,
  userId: string,
  timezone: string
): Promise<string> {
  const [tasks, events] = await Promise.all([
    listTasks(db, userId),
    todaysEvents(db, userId, timezone),
  ]);

  // Las tareas contenedoras son solo agrupaciones; el trabajo real son
  // sus subtareas, así que no se muestran dos veces.
  const containers = containerIds(tasks);
  const hoy = computeHoyState(
    tasks.filter((task) => !containers.has(task.id)),
    events,
    new Date()
  );
  const todayKey = civilDateKeyIn(new Date(), timezone);
  const todayItems = hoy.timeline.filter((item) => item.startAt && civilDateKeyIn(new Date(item.startAt), timezone) === todayKey);

  const lines: string[] = [];

  if (hoy.overdue.length > 0) {
    lines.push("ATRASADAS");
    for (const task of hoy.overdue) {
      lines.push(`${task.title}${describeMinutes(task.estimatedMinutes)}`);
    }
    lines.push("");
  }

  if (todayItems.length > 0) {
    for (const item of todayItems) {
      const prefix = item.type === "event" ? `${formatTimeIn(item.startAt, timezone)} ` : "";
      lines.push(`${prefix}${item.title}`);
    }
    lines.push("");
  }

  if (lines.length === 0) {
    return "Hoy no tienes nada planificado.";
  }

  lines.push(`Trabajo estimado pendiente: ${describeDuration(hoy.estimatedMinutesLeft)}`);

  return lines.join("\n");
}

async function queryPendingReply(
  db: Db,
  userId: string,
  timezone: string
): Promise<string> {
  const tasks = await listTasks(db, userId);
  const active = tasks.filter((task) =>
    ["PENDING", "IN_PROGRESS"].includes(task.status)
  );

  if (active.length === 0) {
    return "No tienes tareas pendientes. Todo al día.";
  }

  const now = new Date();
  const referenceOf = (task: Task): string | null =>
    task.scheduledStart ?? task.deadline;
  const isPast = (task: Task) => {
    const reference = referenceOf(task);
    return reference !== null && new Date(reference) < now;
  };

  const overdue = active.filter(isPast).sort(byScheduledStart);
  const upcoming = active
    .filter((task) => !isPast(task) && referenceOf(task) !== null)
    .sort(byScheduledStart);
  const undated = active.filter((task) => referenceOf(task) === null);

  const describePendingLine = (task: Task, verb: string): string => {
    const when =
      verb === "vencía"
        ? describeCompact(referenceOf(task), timezone)
        : describeCompact(task.scheduledStart, timezone);
    return `${task.title}${describeMinutes(task.estimatedMinutes)} — ${verb} ${when}`;
  };
  const describeUndatedLine = (task: Task): string =>
    `${task.title}${describeMinutes(task.estimatedMinutes)}`;

  const lines = [
    `Tienes ${active.length} tarea${active.length === 1 ? "" : "s"} pendiente${active.length === 1 ? "" : "s"}:`,
    "",
  ];

  if (overdue.length > 0) {
    lines.push("ATRASADAS");
    for (const family of groupWithSubtasks(overdue)) {
      lines.push(describePendingLine(family[0], "vencía"));
      for (const child of family.slice(1)) {
        lines.push(SUBTASK_PREFIX + describePendingLine(child, "vencía"));
      }
    }
    lines.push("");
  }

  if (upcoming.length > 0) {
    lines.push("PRÓXIMAS");
    for (const family of groupWithSubtasks(upcoming)) {
      lines.push(describePendingLine(family[0], "empieza"));
      for (const child of family.slice(1)) {
        lines.push(SUBTASK_PREFIX + describePendingLine(child, "empieza"));
      }
    }
    lines.push("");
  }

  if (undated.length > 0) {
    lines.push("SIN FECHA");
    for (const family of groupWithSubtasks(undated)) {
      lines.push(describeUndatedLine(family[0]));
      for (const child of family.slice(1)) {
        lines.push(SUBTASK_PREFIX + describeUndatedLine(child));
      }
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}

async function queryAllTasksReply(
  db: Db,
  userId: string,
  timezone: string
): Promise<string> {
  const tasks = await listTasks(db, userId);

  if (tasks.length === 0) {
    return "Todavía no has creado ninguna tarea.";
  }

  const groups: { label: string; statuses: Task["status"][] }[] = [
    { label: "PENDIENTES", statuses: ["PENDING", "IN_PROGRESS"] },
    { label: "COMPLETADAS", statuses: ["COMPLETED"] },
    { label: "CANCELADAS", statuses: ["CANCELLED"] },
  ];

  const lines = [
    `Tienes ${tasks.length} tarea${tasks.length === 1 ? "" : "s"} en total:`,
    "",
  ];

  const describeLine = (task: Task): string =>
    `${task.title} — creada el ${describeCompact(task.createdAt, timezone)}`;

  for (const group of groups) {
    const groupTasks = tasks.filter((task) =>
      group.statuses.includes(task.status)
    );
    if (groupTasks.length === 0) continue;
    lines.push(group.label);
    for (const family of groupWithSubtasks(groupTasks)) {
      lines.push(describeLine(family[0]));
      for (const child of family.slice(1)) {
        lines.push(SUBTASK_PREFIX + describeLine(child));
      }
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}

async function queryCurrentReply(
  db: Db,
  userId: string,
  timezone: string
): Promise<string> {
  const [tasks, events] = await Promise.all([
    listTasks(db, userId),
    todaysEvents(db, userId, timezone),
  ]);

  const containers = containerIds(tasks);
  const hoy = computeHoyState(
    tasks.filter((task) => !containers.has(task.id)),
    events,
    new Date()
  );

  if (!hoy.current) {
    return "Ahora mismo no tienes ninguna tarea en curso. Es buen momento para adelantar trabajo.";
  }

  if (hoy.current.minutesLeft === null) {
    return `Ahora te toca: ${hoy.current.task.title}. No tiene hora de fin; avísame cuando la termines.`;
  }

  const minutes = Math.max(0, Math.round(hoy.current.minutesLeft));
  return `Ahora te toca: ${hoy.current.task.title} (te quedan ${describeDuration(minutes)}).`;
}

/**
 * Replanificación (§23, §24): propone recolocar las tareas del resto del
 * día tras un retraso, sin tocar las reuniones fijas. La propuesta se
 * guarda y se ofrece con [Aceptar]/[Modificar].
 */
async function replanDayReply(
  db: Db,
  userId: string,
  chatId: number,
  timezone: string
): Promise<TelegramReply> {
  const [tasks, events] = await Promise.all([
    listTasks(db, userId),
    todaysEvents(db, userId, timezone),
  ]);

  const now = new Date();
  const todayKey = civilDateKeyIn(now, timezone);

  // Tareas de hoy con hora; las IN_PROGRESS cuentan aunque empezaran ayer.
  // Los contenedores se mueven a través de sus subtareas.
  const containers = containerIds(tasks);
  const todaysTasks = tasks.filter(
    (task) =>
      !containers.has(task.id) &&
      ((task.scheduledStart !== null &&
        civilDateKeyIn(new Date(task.scheduledStart), timezone) === todayKey) ||
        task.status === "IN_PROGRESS")
  );

  const proposal = buildReplanProposal(todaysTasks, events, now);

  if (proposal.moves.length === 0) {
    return "He revisado el resto de tu día y encaja bien: no hace falta mover nada.";
  }

  const proposalId = await saveProposal(db, {
    userId,
    chatId: String(chatId),
    payload: {
      moves: proposal.moves,
      delayMinutes: proposal.delayMinutes,
    },
  });

  return {
    text: formatReplanProposal(proposal, timezone),
    keyboard: [
      [
        { text: "✅ Aceptar", callback_data: `replan_accept:${proposalId}` },
        { text: "✏️ Modificar", callback_data: `replan_edit:${proposalId}` },
      ],
    ],
  };
}

/**
 * "Organízame mañana" (§29): la IA propone horario para las tareas sin
 * planificar del día objetivo y el backend valida la propuesta contra
 * reuniones fijas y solapes antes de ofrecerla con [Aceptar]/[Modificar].
 */
async function planDayReply(
  db: Db,
  userId: string,
  chatId: number,
  requestedDay: string | null,
  timezone: string
): Promise<TelegramReply> {
  const now = new Date();

  // Por defecto se planifica mañana en la zona horaria del usuario.
  const dayStart = dayRangeInTz(now, timezone).from;
  const targetDay =
    requestedDay ?? civilDateKeyIn(addDaysUtc(new Date(dayStart), 1), timezone);

  const { from, to } = dayRangeInTz(new Date(`${targetDay}T12:00:00Z`), timezone);
  const events = await listEvents(db, userId, {
    from: new Date(from),
    to: new Date(to),
  });
  const fixedEvents = events.filter((event) => event.status === "CONFIRMED");

  const tasks = await listTasks(db, userId);
  const planContainers = containerIds(tasks);
  const candidates: PlanCandidate[] = tasks
    .filter(
      (task) =>
        !planContainers.has(task.id) &&
        (task.status === "PENDING" || task.status === "IN_PROGRESS") &&
        (!task.scheduledStart ||
          civilDateKeyIn(new Date(task.scheduledStart), timezone) === targetDay)
    )
    .map((task) => ({
      id: task.id,
      title: task.title,
      estimatedMinutes: task.estimatedMinutes,
      deadline: task.deadline,
    }));

  const dayLabel = describeDay(targetDay);

  if (candidates.length === 0) {
    return `No tienes tareas pendientes que planificar para ${dayLabel}.`;
  }

  let slots: unknown;
  try {
    slots = await suggestDayPlan({
      candidates,
      events: fixedEvents as PlanEventBlock[],
      targetDay,
      timezone,
      nowIso: now.toISOString(),
    });
  } catch (cause) {
    console.error("planner error:", cause);
    return "No he podido generar la planificación. Inténtalo de nuevo en un rato.";
  }

  const validation = validatePlanSlots({
    slots: (slots as { slots: Parameters<typeof validatePlanSlots>[0]["slots"] }).slots,
    candidates,
    events: fixedEvents,
    targetDay,
    timezone,
  });

  if (validation.moves.length === 0) {
    return `No he conseguido encajar ninguna tarea en ${dayLabel}. Prueba a decirme qué quieres priorizar.`;
  }

  const proposalId = await saveProposal(db, {
    userId,
    chatId: String(chatId),
    payload: { moves: validation.moves, delayMinutes: 0 },
  });

  const lines = [`🗓️ Propuesta para ${dayLabel}:`, ""];
  for (const move of validation.moves) {
    lines.push(
      `${formatTimeIn(move.newStart, timezone)} → ${formatTimeIn(move.newEnd, timezone)} ${move.title}`
    );
  }
  lines.push("");

  if (validation.unassigned.length > 0) {
    lines.push(
      `Quedan sin hora: ${validation.unassigned.map((task) => task.title).join(", ")}.`,
      ""
    );
  }
  for (const rejected of validation.rejected) {
    lines.push(`⚠️ ${rejected.title}: ${rejected.reason}.`);
  }
  if (fixedEvents.length > 0 && validation.rejected.length === 0) {
    lines.push("");
    lines.push(
      `Respeto tus citas fijas: ${fixedEvents.map((event) => event.title).join(", ")}.`
    );
  }

  return {
    text: lines.join("\n").trim(),
    keyboard: [
      [
        { text: "✅ Aceptar", callback_data: `replan_accept:${proposalId}` },
        { text: "✏️ Modificar", callback_data: `replan_edit:${proposalId}` },
      ],
    ],
  };
}

function addDaysUtc(date: Date, days: number): Date {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function describeDay(targetDay: string): string {
  const formatted = new Intl.DateTimeFormat("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${targetDay}T12:00:00Z`));
  return formatted;
}

function formatReplanProposal(
  proposal: ReplanProposal,
  timezone: string
): string {
  const lines: string[] = [];

  if (proposal.delayMinutes > 0) {
    lines.push(`🔄 Vas ${describeDuration(proposal.delayMinutes)} retrasado.`, "");
  }

  lines.push("He preparado una nueva planificación:", "");

  for (const move of proposal.moves) {
    lines.push(
      `${formatTimeIn(move.newStart, timezone)} → ${formatTimeIn(move.newEnd, timezone)} ${move.title}`
    );
  }
  lines.push("");

  if (proposal.eventsKept.length > 0) {
    lines.push(
      `Mantengo tus citas fijas: ${proposal.eventsKept.map((event) => event.title).join(", ")}.`,
      ""
    );
  }

  return lines.join("\n").trim();
}

async function completeTaskReply(
  db: Db,
  userId: string,
  hint: string
): Promise<string> {
  const task = await findTaskByHint(db, userId, hint);

  if (!task) {
    return `No encuentro ninguna tarea activa que coincida con "${hint}".`;
  }

  await runTaskAction(db, userId, task.id, { action: "complete" });
  return `Completada: ${task.title}`;
}

async function moveTaskReply(
  db: Db,
  userId: string,
  intent: Extract<Intent, { action: "move_task" }>,
  timezone: string
): Promise<string> {
  const task = await findTaskByHint(db, userId, intent.titleHint);

  if (!task) {
    return `No encuentro ninguna tarea que coincida con "${intent.titleHint}".`;
  }

  // "Muéveme X a mañana": fecha sin hora → conserva la hora que tenía
  // (o 09:00 si no tenía ninguna).
  const newStartLocal = intent.newStart.includes("T")
    ? intent.newStart
    : keepTimeOnDay(intent.newStart, task.scheduledStart, timezone);

  const updated = await runTaskAction(db, userId, task.id, {
    action: "move",
    newStart: new Date(localNaiveToUtcIso(newStartLocal, timezone)),
    newEnd: intent.newEnd
      ? new Date(localNaiveToUtcIso(intent.newEnd, timezone))
      : undefined,
  });

  return `"${updated.title}" movida para ${describeInstant(updated.scheduledStart, timezone)}.`;
}

async function postponeTaskReply(
  db: Db,
  userId: string,
  hint: string,
  minutes: number,
  timezone: string
): Promise<string> {
  const task = await findTaskByHint(db, userId, hint);

  if (!task) {
    return `No encuentro ninguna tarea que coincida con "${hint}".`;
  }

  const updated = await runTaskAction(db, userId, task.id, {
    action: "postpone",
    minutes,
  });

  return `"${updated.title}" pospuesta para ${describeInstant(updated.scheduledStart, timezone)}.`;
}

async function cancelItemReply(
  db: Db,
  userId: string,
  hint: string,
  itemType: "task" | "event" | "any"
): Promise<string> {
  if (itemType !== "event") {
    const task = await findTaskByHint(db, userId, hint);
    if (task) {
      await runTaskAction(db, userId, task.id, { action: "cancel" });
      return `Cancelada la tarea: ${task.title}`;
    }
    if (itemType === "task") {
      return `No encuentro ninguna tarea que coincida con "${hint}".`;
    }
  }

  const event = await findEventByHint(db, userId, hint);
  if (event) {
    await cancelEvent(db, userId, event.id);
    return `Cancelado el evento: ${event.title}`;
  }

  return `No encuentro nada que coincida con "${hint}".`;
}

async function findTaskByHint(db: Db, userId: string, hint: string): Promise<Task | null> {
  const tasks = await listTasks(db, userId);
  const needle = hint.toLowerCase();
  const matches = tasks.filter(
    (task) =>
      ["PENDING", "IN_PROGRESS"].includes(task.status) &&
      task.title.toLowerCase().includes(needle)
  );

  if (matches.length === 0) {
    return null;
  }

  return matches.sort(byScheduledStart).at(0) ?? matches[0];
}

async function findEventByHint(db: Db, userId: string, hint: string): Promise<Event | null> {
  const events = await listEvents(db, userId, {
    from: new Date(Date.now() - 365 * 24 * 3600_000),
    to: new Date(Date.now() + 365 * 24 * 3600_000),
  });

  const needle = hint.toLowerCase();
  const matches = events.filter(
    (event) => event.status === "CONFIRMED" && event.title.toLowerCase().includes(needle)
  );

  if (matches.length === 0) {
    return null;
  }

  return matches.sort((a, b) => a.startAt.localeCompare(b.startAt))[0];
}

async function todaysEvents(db: Db, userId: string, timezone: string): Promise<Event[]> {
  const { from, to } = dayRangeInTz(new Date(), timezone);
  return listEvents(db, userId, { from: new Date(from), to: new Date(to) });
}

function byScheduledStart(a: Task, b: Task): number {
  const av = a.scheduledStart ?? "9999";
  const bv = b.scheduledStart ?? "9999";
  return av.localeCompare(bv);
}

const SUBTASK_PREFIX = "  ↳ ";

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

function describeCompact(
  iso: string | null,
  timezone: string
): string {
  if (!iso) return "sin fecha";
  return new Intl.DateTimeFormat("es-ES", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone,
  }).format(new Date(iso));
}

function describeMinutes(minutes: number | null): string {
  return minutes ? ` — ${describeDuration(minutes)}` : "";
}
