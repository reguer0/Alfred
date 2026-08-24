import { ACTIVE_TASK_STATUSES } from "@/lib/types";
import type { Task } from "@/lib/types";

// Una tarea está "en curso ahora" si su ventana de tiempo cubre el
// presente, aunque nadie haya pulsado Iniciar (el estado guardado y
// la realidad pueden no coincidir).
export function isTaskActiveNow(task: Task, now: Date = new Date()): boolean {
  if (!(ACTIVE_TASK_STATUSES as readonly string[]).includes(task.status)) {
    return false;
  }
  if (!task.scheduledStart) {
    return false;
  }
  if (new Date(task.scheduledStart) > now) {
    return false;
  }
  if (task.scheduledEnd && new Date(task.scheduledEnd) <= now) {
    return false;
  }
  return true;
}
