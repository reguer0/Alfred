import type { Task } from "@/lib/types";

/** Ids de tareas que son contenedoras (tienen al menos una subtarea). */
export function containerIds(tasks: Task[]): Set<string> {
  const ids = new Set<string>();
  for (const task of tasks) {
    if (task.parentTaskId) {
      ids.add(task.parentTaskId);
    }
  }
  return ids;
}

/**
 * Agrupa cada tarea con sus subtareas presentes en la lista, padre
 * primero; una subtarea cuyo padre no está en la lista va como fila
 * propia para no perderla.
 */
export function groupWithSubtasks(tasks: Task[]): Task[][] {
  const presentIds = new Set(tasks.map((task) => task.id));
  const childrenOf = new Map<string, Task[]>();
  for (const task of tasks) {
    if (!task.parentTaskId || !presentIds.has(task.parentTaskId)) continue;
    const siblings = childrenOf.get(task.parentTaskId) ?? [];
    siblings.push(task);
    childrenOf.set(task.parentTaskId, siblings);
  }

  const rows: Task[][] = [];
  for (const task of tasks) {
    if (task.parentTaskId !== null && presentIds.has(task.parentTaskId)) continue;
    rows.push([task, ...(childrenOf.get(task.id) ?? [])]);
  }
  return rows;
}

/** Subtareas directas agrupadas por id de padre. */
export function subtasksByParent(tasks: Task[]): Map<string, Task[]> {
  const ids = new Set(tasks.map((task) => task.id));
  const childrenOf = new Map<string, Task[]>();
  for (const task of tasks) {
    if (!task.parentTaskId || !ids.has(task.parentTaskId)) continue;
    const siblings = childrenOf.get(task.parentTaskId) ?? [];
    siblings.push(task);
    childrenOf.set(task.parentTaskId, siblings);
  }
  return childrenOf;
}
