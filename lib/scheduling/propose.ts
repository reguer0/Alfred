import { listEvents } from "@/lib/events/service";
import { listTasks } from "@/lib/tasks/service";
import { findFirstSlot, type BusyInterval } from "@/lib/scheduling/slots";
import {
  civilDateKeyIn,
  dayRangeInTz,
  localNaiveToUtcIso,
} from "@/lib/utils/date";
import type { PendingProposal, Task } from "@/lib/types";
import type { Db } from "@/lib/supabase/types";

export interface ProposalParams {
  db: Db;
  userId: string;
  timezone: string;
  eveningReviewTime: string;
  task: Task;
  now: Date;
  saveProposal?: (proposal: PendingProposal | null) => Promise<void>;
}

export function isActiveTaskStatus(status: Task["status"]): boolean {
  return status === "PENDING" || status === "IN_PROGRESS";
}

export function formatClock(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone,
  }).format(new Date(iso));
}

function tomorrowSameTime(task: Task, timezone: string): string | null {
  const reference = task.scheduledStart ?? task.scheduledEnd;
  if (!reference) return null;

  const date = new Date(reference);
  const dayKey = civilDateKeyIn(date, timezone);
  const nextDay = new Date(`${dayKey}T12:00:00Z`);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  const time = formatClock(reference, timezone);
  return `${civilDateKeyIn(nextDay, timezone)}T${time}`;
}

/**
 * Intervalos ocupados (eventos confirmados + tareas activas con hora) que
 * solapan la ventana [fromMs, toMs]. Sirve tanto para el dispatcher como
 * para colocar tareas nuevas en huecos libres.
 */
export async function collectBusyIntervals(
  db: Db,
  userId: string,
  window: { fromMs: number; toMs: number },
  excludeTaskId?: string
): Promise<BusyInterval[]> {
  const [events, tasks] = await Promise.all([
    listEvents(db, userId, {
      from: new Date(window.fromMs),
      to: new Date(window.toMs),
    }),
    listTasks(db, userId),
  ]);

  const busy: BusyInterval[] = [];

  for (const event of events) {
    if (event.status !== "CONFIRMED") continue;
    busy.push({
      start: Date.parse(event.startAt),
      end: Date.parse(event.endAt),
    });
  }

  for (const other of tasks) {
    if (excludeTaskId && other.id === excludeTaskId) continue;
    if (!isActiveTaskStatus(other.status)) continue;
    if (!other.scheduledStart || !other.scheduledEnd) continue;
    const start = Date.parse(other.scheduledStart);
    const end = Date.parse(other.scheduledEnd);
    if (end <= window.fromMs || start >= window.toMs) continue;
    busy.push({ start, end });
  }

  return busy;
}

/**
 * Primer hueco libre hoy entre "now" y la revisión nocturna para una
 * duración dada. Devuelve ISO o null si no cabe.
 */
export async function findSlotToday(
  db: Db,
  userId: string,
  timezone: string,
  eveningReviewTime: string,
  neededMinutes: number,
  now: Date
): Promise<string | null> {
  const dayKey = civilDateKeyIn(now, timezone);
  const { to: dayEnd } = dayRangeInTz(now, timezone);
  const planningEndIso = localNaiveToUtcIso(`${dayKey}T${eveningReviewTime}`, timezone);
  const limit = Math.min(Date.parse(planningEndIso), Date.parse(dayEnd));

  if (limit <= now.getTime()) return null;

  const busy = await collectBusyIntervals(db, userId, {
    fromMs: now.getTime(),
    toMs: limit,
  });
  const slotMs = findFirstSlot(busy, now.getTime(), limit, neededMinutes);

  return slotMs === null ? null : new Date(slotMs).toISOString();
}

/**
 * Propuesta de recolocación para una tarea atrasada: primer hueco libre hoy
 * (respetando eventos y otras tareas, hasta la revisión nocturna) o, si no
 * cabe, mañana a la misma hora. Si hay propuesta concreta y se pasa
 * saveProposal, la persiste para poder aceptarla con un "sí".
 */
export async function buildRescheduleProposal(
  params: ProposalParams
): Promise<string> {
  const { db, userId, timezone, eveningReviewTime, task, now, saveProposal } =
    params;

  const neededMinutes = task.estimatedMinutes ?? 60;
  const dayKey = civilDateKeyIn(now, timezone);
  const { to: dayEnd } = dayRangeInTz(now, timezone);
  const planningEndIso = localNaiveToUtcIso(
    `${dayKey}T${eveningReviewTime}`,
    timezone
  );
  const limit = Math.min(Date.parse(planningEndIso), Date.parse(dayEnd));

  if (limit > now.getTime()) {
    const slotMs = await (async () => {
      const busy = await collectBusyIntervals(db, userId, {
        fromMs: now.getTime(),
        toMs: limit,
      }, task.id);
      return findFirstSlot(busy, now.getTime(), limit, neededMinutes);
    })();

    if (slotMs !== null) {
      const startIso = new Date(slotMs).toISOString();
      const clock = formatClock(startIso, timezone);

      if (saveProposal) {
        await saveProposal({
          taskId: task.id,
          taskTitle: task.title,
          startIso,
          reason: "overdue_slot",
        });
      }

      return `Hay un hueco hoy a las ${clock}. Responde "sí" para colocarla ahí, "pásala a mañana" o "cancela la tarea".`;
    }
  }

  const tomorrow = tomorrowSameTime(task, timezone);
  if (tomorrow) {
    const time = formatClock(tomorrow, timezone);
    return `Hoy ya no queda hueco. Di "pásala a mañana" (quedaría a las ${time}) o dime otra hora.`;
  }

  return `Hoy ya no queda hueco. Di "pásala a mañana", dime otra hora o "cancela la tarea".`;
}
