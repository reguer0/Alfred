import { ACTIVE_TASK_STATUSES } from "@/lib/types";
import type { Event, Task } from "@/lib/types";
import { DISPLAY_TIMEZONE, dayRangeInTz } from "@/lib/utils/date";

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

export function computeHoyState(
  tasks: Task[],
  events: Event[],
  now: Date,
  timezone: string = DISPLAY_TIMEZONE
): HoyState {
  const activeTasks = tasks.filter((task) =>
    (ACTIVE_TASK_STATUSES as readonly string[]).includes(task.status)
  );

  const { from: dayFrom, to: dayTo } = dayRangeInTz(now, timezone);
  const dayFromMs = new Date(dayFrom).getTime();
  const dayToMs = new Date(dayTo).getTime();

  // Solapa el día de hoy de forma real (un elemento que cruza medianoche
  // aparece el día en que sigue en curso).
  const overlapsToday = (startIso: string, endIso?: string): boolean => {
    const start = new Date(startIso).getTime();
    const end = endIso ? new Date(endIso).getTime() : start;
    return start < dayToMs && end > dayFromMs;
  };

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

  // "Después" solo muestra lo que queda de hoy (coherente con su texto).
  const upcomingTasks = activeTasks
    .filter(
      (task) =>
        task.scheduledStart &&
        new Date(task.scheduledStart) > now &&
        new Date(task.scheduledStart) < new Date(dayTo)
    )
    .map(toTimelineItem);
  const upcomingEvents = events
    .filter(
      (event) =>
        event.status === "CONFIRMED" &&
        new Date(event.startAt) > now &&
        new Date(event.startAt) < new Date(dayTo)
    )
    .map(toTimelineItem);

  const upcoming = [...upcomingEvents, ...upcomingTasks]
    .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())
    .slice(0, 5);

  const overdue = tasks
    .filter((task) => isOverdue(task, now))
    .sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime());

  const todayEvents = events
    .filter(
      (event) => event.status === "CONFIRMED" && overlapsToday(event.startAt, event.endAt)
    )
    .map(toTimelineItem);
  const scheduledToday = tasks
    .filter((task) => task.scheduledStart && overlapsToday(task.scheduledStart, task.scheduledEnd ?? undefined))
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
