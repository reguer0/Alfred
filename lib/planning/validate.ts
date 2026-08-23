import type { ReplanMove } from "@/lib/replan/plan";
import {
  type PlanCandidate,
  type PlanEventBlock,
  type PlanSlot,
} from "@/lib/planning/schema";
import { civilDateKeyIn, localNaiveToUtcIso } from "@/lib/utils/date";

/**
 * Validación de la propuesta de la IA (guia.txt §29): el motor comprueba
 * que cada ranura exista, caiga dentro del día objetivo, respete las
 * reuniones fijas y no solape con las demás. Lo inválido se descarta con
 * su motivo; lo válido se convierte en movimientos aplicables.
 */

export interface PlanValidationInput {
  slots: PlanSlot[];
  candidates: PlanCandidate[];
  events: PlanEventBlock[];
  targetDay: string; // AAAA-MM-DD
  timezone: string;
  defaultDurationMinutes?: number;
}

export interface PlanValidationResult {
  moves: ReplanMove[];
  rejected: Array<{ taskId: string; title: string; reason: string }>;
  unassigned: PlanCandidate[];
}

const MIN_DURATION_MINUTES = 5;
const MAX_DURATION_MINUTES = 600;

export function validatePlanSlots(
  input: PlanValidationInput
): PlanValidationResult {
  const { slots, candidates, events, targetDay, timezone } = input;
  const defaultDuration = input.defaultDurationMinutes ?? 30;

  const candidateById = new Map(candidates.map((task) => [task.id, task]));
  const eventBlocks = events.map((event) => ({
    start: new Date(event.startAt).getTime(),
    end: new Date(event.endAt).getTime(),
    title: event.title,
  }));

  const moves: ReplanMove[] = [];
  const rejected: PlanValidationResult["rejected"] = [];
  const chosen: Array<{ start: number; end: number }> = [];
  const assignedIds = new Set<string>();

  for (const slot of slots) {
    const task = candidateById.get(slot.taskId);

    if (!task || assignedIds.has(task.id)) {
      rejected.push({
        taskId: slot.taskId,
        title: task?.title ?? "desconocida",
        reason: task
          ? "propuesta más de una vez"
          : "la tarea no existe o no es planificable ese día",
      });
      continue;
    }

    let startMs: number;
    let endMs: number;
    try {
      const startIso = localNaiveToUtcIso(`${targetDay}T${slot.start}`, timezone);
      const durationMinutes = Math.min(
        MAX_DURATION_MINUTES,
        Math.max(
          MIN_DURATION_MINUTES,
          slot.durationMinutes ?? task.estimatedMinutes ?? defaultDuration
        )
      );
      startMs = new Date(startIso).getTime();
      endMs = startMs + durationMinutes * 60_000;

      // Tanto el inicio como el fin deben caer dentro del día objetivo.
      if (
        civilDateKeyIn(new Date(startMs), timezone) !== targetDay ||
        civilDateKeyIn(new Date(endMs), timezone) !== targetDay
      ) {
        throw new Error("fuera del día");
      }
    } catch {
      rejected.push({
        taskId: task.id,
        title: task.title,
        reason: `ranura no válida (${slot.start})`,
      });
      continue;
    }

    const conflictingEvent = eventBlocks.find(
      (block) => startMs < block.end && endMs > block.start
    );
    if (conflictingEvent) {
      rejected.push({
        taskId: task.id,
        title: task.title,
        reason: `choca con "${conflictingEvent.title}"`,
      });
      continue;
    }

    if (chosen.some((other) => startMs < other.end && endMs > other.start)) {
      rejected.push({
        taskId: task.id,
        title: task.title,
        reason: "solapa con otra tarea propuesta",
      });
      continue;
    }

    chosen.push({ start: startMs, end: endMs });
    assignedIds.add(task.id);
    moves.push({
      taskId: task.id,
      title: task.title,
      oldStart: null,
      oldEnd: null,
      newStart: new Date(startMs).toISOString(),
      newEnd: new Date(endMs).toISOString(),
    });
  }

  moves.sort((a, b) => a.newStart.localeCompare(b.newStart));

  return {
    moves,
    rejected,
    unassigned: candidates.filter((task) => !assignedIds.has(task.id)),
  };
}
