import { ACTIVE_TASK_STATUSES } from "@/lib/types";
import type { Event, Task } from "@/lib/types";

export interface CurrentTaskInfo {
  task: Task;
  // Con hora de fin se pueden calcular; sin ella, son nulos.
  progress: number | null;
  minutesLeft: number | null;
}

export interface TimelineItem {
  id: string;
  type: "task" | "event";
  title: string;
  startAt: string;
  endAt?: string;
  status: string;
}

export interface HoyState {
  current: CurrentTaskInfo | null;
  upcoming: TimelineItem[];
  overdue: Task[];
  timeline: TimelineItem[];
  estimatedMinutesLeft: number;
}

function isOverdue(task: Task, now: Date): boolean {
  return (
    (ACTIVE_TASK_STATUSES as readonly string[]).includes(task.status) &&
    task.deadline !== null &&
    new Date(task.deadline) < now
  );
}

function toTimelineItem(item: Task | Event): TimelineItem {
  if ("scheduledStart" in item) {
    return {
      id: item.id,
      type: "task",
      title: item.title,
      startAt: item.scheduledStart ?? "",
      endAt: item.scheduledEnd ?? undefined,
      status: item.status,
    };
  }
  return {
    id: item.id,
    type: "event",
    title: item.title,
    startAt: item.startAt,
    endAt: item.endAt,
    status: item.status,
  };
}

export function computeHoyState(tasks: Task[], events: Event[], now: Date): HoyState {
  const activeTasks = tasks.filter((task) =>
    (ACTIVE_TASK_STATUSES as readonly string[]).includes(task.status)
  );

  // Tarea actual: su hora de inicio ya llegó y (si tiene fin) aún no pasó.
  // No exigir fin evita que las tareas abiertas ("empieza ya") desaparezcan.
  const currentEntry = activeTasks
    .filter(
      (task) =>
        task.scheduledStart &&
        new Date(task.scheduledStart) <= now &&
        (!task.scheduledEnd || now < new Date(task.scheduledEnd))
    )
    .sort(
      (a, b) =>
        new Date(b.scheduledStart!).getTime() - new Date(a.scheduledStart!).getTime()
    )[0];

  let current: CurrentTaskInfo | null = null;
  if (currentEntry?.scheduledStart) {
    const start = new Date(currentEntry.scheduledStart).getTime();
    if (currentEntry.scheduledEnd) {
      const end = new Date(currentEntry.scheduledEnd).getTime();
      const progress = Math.min(100, Math.max(0, ((now.getTime() - start) / (end - start)) * 100));
      const minutesLeft = Math.max(0, Math.round((end - now.getTime()) / 60_000));
      current = { task: currentEntry, progress, minutesLeft };
    } else {
      current = { task: currentEntry, progress: null, minutesLeft: null };
    }
  }

  const upcomingTasks = activeTasks
    .filter((task) => task.scheduledStart && new Date(task.scheduledStart) > now)
    .map(toTimelineItem);
  const upcomingEvents = events
    .filter((event) => event.status === "CONFIRMED" && new Date(event.startAt) > now)
    .map(toTimelineItem);

  const upcoming = [...upcomingEvents, ...upcomingTasks]
    .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())
    .slice(0, 5);

  const overdue = tasks
    .filter((task) => isOverdue(task, now))
    .sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime());

  const todayEvents = events
    .filter((event) => event.status === "CONFIRMED")
    .map(toTimelineItem);
  const scheduledToday = tasks
    .filter((task) => task.scheduledStart)
    .map(toTimelineItem);

  const timeline = [...todayEvents, ...scheduledToday].sort(
    (a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime()
  );

  const estimatedMinutesLeft = activeTasks.reduce(
    (total, task) => total + (task.estimatedMinutes ?? 0),
    0
  );

  return { current, upcoming, overdue, timeline, estimatedMinutesLeft };
}
