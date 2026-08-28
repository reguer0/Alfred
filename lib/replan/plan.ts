import { ACTIVE_TASK_STATUSES } from "@/lib/types";
import type { Event, Task } from "@/lib/types";

/**
 * Replanificación del resto del día (guia.txt §23, §24).
 *
 * Detección de retraso: si hay una tarea en curso cuya ventana ya terminó,
 * el retraso es lo transcurrido desde su fin planificado y el resto de
 * tareas se recoloca a partir de ahora.
 *
 * Las reuniones fijas (eventos confirmados) nunca se mueven: si una tarea
 * colisiona con una, se coloca justo después (§24).
 */

export interface ReplanMove {
  taskId: string;
  title: string;
  oldStart: string | null;
  oldEnd: string | null;
  newStart: string;
  newEnd: string;
}

export interface KeptEvent {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
}

export interface ReplanProposal {
  moves: ReplanMove[];
  delayMinutes: number;
  currentTaskId: string | null;
  eventsKept: KeptEvent[];
}

interface FixedBlock extends KeptEvent {
  start: number;
  end: number;
}

const ROUNDING_MS = 5 * 60_000;
const MIN_DURATION_MS = 5 * 60_000;
const DEFAULT_DURATION_MS = 30 * 60_000;
// Una tarea activa cuyo fin planificado fue hace menos de esto cuenta como
// "aún en curso pero retrasada"; más allá se considera trabajo abandonado.
const OVERRUN_LOOKBACK_MS = 6 * 60 * 60_000;

export function buildReplanProposal(
  tasks: Task[],
  events: Event[],
  now: Date
): ReplanProposal {
  const nowMs = now.getTime();
  const active = tasks.filter((task) =>
    (ACTIVE_TASK_STATUSES as readonly string[]).includes(task.status)
  );

  const byScheduledStart = (a: Task, b: Task): number =>
    a.scheduledStart!.localeCompare(b.scheduledStart!);

  const started = (task: Task): number =>
    new Date(task.scheduledStart!).getTime();
  const ended = (task: Task): number =>
    new Date(task.scheduledEnd!).getTime();

  // Precedencia para elegir la tarea en curso:
  // 1. La última IN_PROGRESS iniciada hace poco (arranque explícito del
  //    usuario: sigue trabajando en ella aunque se haya pasado de hora, §23).
  // 2. La última tarea cuya ventana planificada cubre ahora.
  // 3. La última activa cuyo fin planificado pasó hace poco (retraso residual).
  const current =
    active
      .filter(
        (task) =>
          task.status === "IN_PROGRESS" &&
          task.scheduledStart !== null &&
          started(task) <= nowMs &&
          nowMs - started(task) < OVERRUN_LOOKBACK_MS
      )
      .sort(byScheduledStart)
      .at(-1) ??
    active
      .filter(
        (task) =>
          task.scheduledStart !== null &&
          task.scheduledEnd !== null &&
          started(task) <= nowMs &&
          nowMs < ended(task)
      )
      .sort(byScheduledStart)
      .at(-1) ??
    active
      .filter(
        (task) =>
          task.scheduledEnd !== null &&
          ended(task) <= nowMs &&
          nowMs - ended(task) < OVERRUN_LOOKBACK_MS
      )
      .sort((a, b) => ended(a) - ended(b))
      .at(-1) ??
    null;

  let delayMinutes = 0;
  let cursor = nowMs;

  if (current) {
    // Una tarea iniciada sin hora de fin no tiene retraso computable; se
    // retoma desde ahora.
    const plannedEnd = current.scheduledEnd
      ? new Date(current.scheduledEnd).getTime()
      : null;
    if (plannedEnd !== null) {
      delayMinutes = Math.max(
        0,
        Math.round((nowMs - plannedEnd) / 60_000)
      );
      cursor = Math.max(nowMs, plannedEnd);
    }
  }

  cursor = roundUpToStep(cursor);

  const fixedBlocks: FixedBlock[] = events
    .filter(
      (event) =>
        event.status === "CONFIRMED" &&
        new Date(event.endAt).getTime() > cursor
    )
    .sort((a, b) => a.startAt.localeCompare(b.startAt))
    .map((event) => ({
      id: event.id,
      title: event.title,
      startAt: event.startAt,
      endAt: event.endAt,
      start: new Date(event.startAt).getTime(),
      end: new Date(event.endAt).getTime(),
    }));

  const candidates = active
    .filter((task) => task.id !== current?.id && task.scheduledStart !== null)
    .sort((a, b) => a.scheduledStart!.localeCompare(b.scheduledStart!));

  const moves: ReplanMove[] = [];
  const eventsKept: KeptEvent[] = [];

  for (const task of candidates) {
    const durationMs = durationOf(task);
    const slot = nextFreeSlot(cursor, durationMs, fixedBlocks, eventsKept);
    cursor = slot.end;

    const oldStartMs = task.scheduledStart
      ? new Date(task.scheduledStart).getTime()
      : null;
    const changed =
      oldStartMs === null || Math.abs(oldStartMs - slot.start) >= 60_000;

    if (!changed) {
      continue;
    }

    moves.push({
      taskId: task.id,
      title: task.title,
      oldStart: task.scheduledStart,
      oldEnd: task.scheduledEnd,
      newStart: new Date(slot.start).toISOString(),
      newEnd: new Date(slot.end).toISOString(),
    });
  }

  return {
    moves,
    delayMinutes,
    currentTaskId: current?.id ?? null,
    eventsKept,
  };
}

function durationOf(task: Task): number {
  if (task.estimatedMinutes !== null) {
    return Math.max(MIN_DURATION_MS, task.estimatedMinutes * 60_000);
  }
  if (task.scheduledStart && task.scheduledEnd) {
    return Math.max(
      MIN_DURATION_MS,
      new Date(task.scheduledEnd).getTime() -
        new Date(task.scheduledStart).getTime()
    );
  }
  return DEFAULT_DURATION_MS;
}

function nextFreeSlot(
  start: number,
  durationMs: number,
  blocks: FixedBlock[],
  eventsKept: KeptEvent[]
): { start: number; end: number } {
  let cursor = start;

  for (const block of blocks) {
    if (block.end <= cursor) {
      continue;
    }
    if (block.start >= cursor + durationMs) {
      break;
    }
    if (!eventsKept.some((kept) => kept.id === block.id)) {
      eventsKept.push(block);
    }
    cursor = block.end;
  }

  return { start: cursor, end: cursor + durationMs };
}

function roundUpToStep(ms: number): number {
  return Math.ceil(ms / ROUNDING_MS) * ROUNDING_MS;
}
