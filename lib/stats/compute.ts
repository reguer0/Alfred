import { civilDateKeyIn, startOfWeekIn, addDays } from "@/lib/utils/date";
import { ACTIVE_TASK_STATUSES } from "@/lib/types";
import type { Task } from "@/lib/types";

export interface WeekDayStat {
  dayKey: string;
  label: string;
  completed: number;
  minutes: number;
}

export interface EstimateAccuracy {
  measured: number;
  onTarget: number;
}

export interface StatsSummary {
  week: WeekDayStat[];
  pending: number;
  inProgress: number;
  completedTotal: number;
  cancelledTotal: number;
  overdueNow: number;
  estimatedMinutes: number;
  realMinutes: number | null;
  accuracy: EstimateAccuracy | null;
}

const ACCURACY_TOLERANCE = 0.25;

function isOverdue(task: Task, now: Date): boolean {
  return (
    (ACTIVE_TASK_STATUSES as readonly string[]).includes(task.status) &&
    task.deadline !== null &&
    new Date(task.deadline) < now
  );
}

function estimateDeviation(task: Task): number | null {
  if (
    !task.scheduledStart ||
    !task.completedAt ||
    task.estimatedMinutes === null
  ) {
    return null;
  }

  const planned = new Date(task.scheduledStart).getTime();
  const finished = new Date(task.completedAt).getTime();
  const realMinutes = Math.max(0, Math.round((finished - planned) / 60_000));

  return realMinutes / task.estimatedMinutes;
}

export function computeStats(tasks: Task[], now: Date, timezone: string): StatsSummary {
  // La semana se calcula en la zona del usuario: usar un huso fijo mezclaría
  // días y perdería tareas del gráfico para usuarios no-Madrid.
  const weekStart = startOfWeekIn(now, timezone);
  const formatter = new Intl.DateTimeFormat("es-ES", {
    weekday: "short",
    timeZone: timezone,
  });

  const week: WeekDayStat[] = Array.from({ length: 7 }, (_, index) => {
    const day = addDays(weekStart, index);
    return {
      dayKey: civilDateKeyIn(day, timezone),
      label: formatter.format(day).replace(".", ""),
      completed: 0,
      minutes: 0,
    };
  });

  let estimatedMinutes = 0;
  let realMinutesSum = 0;
  let realMeasurements = 0;
  let onTargetCount = 0;

  for (const task of tasks) {
    if (task.completedAt && task.status === "COMPLETED") {
      const key = civilDateKeyIn(new Date(task.completedAt), timezone);
      const entry = week.find((day) => day.dayKey === key);
      if (entry) {
        entry.completed += 1;
        entry.minutes += task.estimatedMinutes ?? 0;
      }

      if (task.estimatedMinutes !== null) {
        const deviation = estimateDeviation(task);
        if (deviation !== null) {
          // Solo se acumulan mediciones comparables: una tarea completada
          // con estimación pero sin scheduledStart no cuenta en "estimado"
          // si tampoco cuenta en "real" (evita una desviación falsa).
          estimatedMinutes += task.estimatedMinutes;
          realMeasurements += 1;
          realMinutesSum += Math.round(deviation * task.estimatedMinutes);
          if (Math.abs(deviation - 1) <= ACCURACY_TOLERANCE) {
            onTargetCount += 1;
          }
        }
      }
    }
  }

  return {
    week,
    pending: tasks.filter((task) => task.status === "PENDING").length,
    inProgress: tasks.filter((task) => task.status === "IN_PROGRESS").length,
    completedTotal: tasks.filter((task) => task.status === "COMPLETED").length,
    cancelledTotal: tasks.filter((task) => task.status === "CANCELLED").length,
    overdueNow: tasks.filter((task) => isOverdue(task, now)).length,
    estimatedMinutes,
    realMinutes: realMeasurements > 0 ? realMinutesSum : null,
    accuracy:
      realMeasurements > 0
        ? { measured: realMeasurements, onTarget: onTargetCount }
        : null,
  };
}
