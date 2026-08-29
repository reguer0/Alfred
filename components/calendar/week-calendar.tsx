"use client";

import { useMemo, useState, type DragEvent, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { GripVertical } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import {
  civilDateKey,
  DISPLAY_TIMEZONE,
  localNaiveToUtcIso,
} from "@/lib/utils/date";
import type { TaskStatus } from "@/lib/types";
import { QuickAddDialog } from "@/components/calendar/quick-add-dialog";

const HOURS_PER_DAY = 24;
const MINUTES_PER_HOUR = 60;
const HOUR_HEIGHT = 46;
const TOTAL_HEIGHT = HOURS_PER_DAY * HOUR_HEIGHT;
const TOTAL_MINUTES = HOURS_PER_DAY * MINUTES_PER_HOUR;
const DEFAULT_TASK_MINUTES = 60;

export interface CalendarTaskItem {
  id: string;
  title: string;
  scheduledStart: string;
  scheduledEnd: string | null;
  estimatedMinutes: number | null;
  status: TaskStatus;
}

export interface CalendarEventItem {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
}

export interface CalendarDayInfo {
  key: string;
  label: string;
  dayNumber: number;
  isToday: boolean;
}

interface WeekCalendarProps {
  days: CalendarDayInfo[];
  tasks: CalendarTaskItem[];
  events: CalendarEventItem[];
}

interface Item {
  key: string;
  kind: "task" | "event";
  startMin: number;
  endMin: number;
  done: boolean;
  task?: CalendarTaskItem;
  event?: CalendarEventItem;
}

interface PlacedItem extends Item {
  top: number;
  height: number;
  leftPct: number;
  widthPct: number;
}

/**
 * Calendario semanal en rejilla de horas: cada día es una columna con las
 * 24 horas del día y cada tarea/reunión se dibuja dentro de su franja
 * horaria. Arrastrar una tarea a otra hora o día la replanifica (conserva
 * la duración); las reuniones fijas no se mueven.
 */
export function WeekCalendar({ days, tasks, events }: WeekCalendarProps) {
  const router = useRouter();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ dayKey: string; minutes: number } | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ dayKey: string; minutes: number } | null>(
    null,
  );

  const placedByDay = useMemo(() => {
    const buckets = new Map<string, Item[]>();

    for (const event of events) {
      const startMin = localMinutesOfDay(event.startAt);
      const durationMin = Math.max(
        15,
        Math.round(
          (new Date(event.endAt).getTime() - new Date(event.startAt).getTime()) /
            60000,
        ),
      );
      pushItem(buckets, civilDateKey(event.startAt), {
        key: `event-${event.id}`,
        kind: "event",
        startMin,
        endMin: clampMinutes(startMin + durationMin),
        done: false,
        event,
      });
    }

    for (const task of tasks) {
      const startMin = localMinutesOfDay(task.scheduledStart);
      pushItem(buckets, civilDateKey(task.scheduledStart), {
        key: `task-${task.id}`,
        kind: "task",
        startMin,
        endMin: clampMinutes(startMin + taskDurationMinutes(task)),
        done: task.status === "COMPLETED",
        task,
      });
    }

    const result = new Map<string, PlacedItem[]>();
    for (const [dayKey, items] of buckets) {
      items.sort(
        (a, b) =>
          a.startMin - b.startMin || a.endMin - b.endMin || a.key.localeCompare(b.key),
      );
      result.set(dayKey, layoutOverlapping(items));
    }
    return result;
  }, [events, tasks]);

  async function moveTask(dayKey: string, minutes: number) {
    const task = tasks.find((candidate) => candidate.id === draggingId);
    setDraggingId(null);
    setDrop(null);

    if (!task) return;

    const targetIso = localNaiveToUtcIso(
      `${dayKey}T${labelForMinute(minutes)}`,
      DISPLAY_TIMEZONE,
    );
    if (targetIso === new Date(task.scheduledStart).toISOString()) return;

    setError(null);
    setSaving(true);
    try {
      await apiFetch(`/api/tasks/${task.id}/actions`, {
        method: "POST",
        body: JSON.stringify({ action: "move", newStart: targetIso }),
      });
      router.refresh();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No se pudo mover la tarea",
      );
    } finally {
      setSaving(false);
    }
  }

  function handleDragOver(dayKey: string) {
    return (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setDrop({ dayKey, minutes: minutesFromPointer(event) });
    };
  }

  function handleDragLeave(dayKey: string) {
    return (event: DragEvent<HTMLDivElement>) => {
      if (event.currentTarget.contains(event.relatedTarget as Node)) return;
      setDrop((current) => (current?.dayKey === dayKey ? null : current));
    };
  }

  function handleDrop(dayKey: string) {
    return (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      void moveTask(dayKey, minutesFromPointer(event));
    };
  }

  function handleColumnClick(dayKey: string) {
    return (event: MouseEvent<HTMLDivElement>) => {
      if (saving) return;
      const minutes = minutesFromPosition(event.currentTarget, event.clientY);
      if (minutes < 0) return;
      setDraft({ dayKey, minutes });
    };
  }

  const now = new Date();
  const nowMin = localMinutesOfDay(now.toISOString());

  return (
    <div className="space-y-3">
      <p className="page-header text-xs text-foreground">
        Haz clic en una hora vacía para crear una tarea o reunión. Arrastra una
        tarea a otra hora o día para replanificarla (conserva la duración). Las
        reuniones fijas no se pueden arrastrar.
      </p>

      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      )}

      <div
        className="overflow-auto rounded-lg border bg-background"
        style={{ maxHeight: "calc(100vh - 8rem)" }}
      >
        <div className="min-w-[1120px]">
          <div className="sticky top-0 z-20 flex border-b bg-background">
            <div className="sticky left-0 z-30 w-14 shrink-0 bg-background" />
            {days.map((day) => (
              <div
                key={day.key}
                className={`flex min-w-[10rem] flex-1 items-center justify-center gap-1.5 border-l px-2 py-2 ${
                  day.isToday ? "bg-primary/5" : ""
                }`}
              >
                <span className="text-sm font-medium">{day.label}</span>
                <span className="text-sm text-foreground/90">
                  {day.dayNumber}
                </span>
                {day.isToday && (
                  <Badge className="ml-0.5" variant="default">
                    Hoy
                  </Badge>
                )}
              </div>
            ))}
          </div>

          <div className="flex">
            <div className="sticky left-0 z-20 w-14 shrink-0 bg-background">
              {Array.from({ length: HOURS_PER_DAY }, (_, hour) => (
                <div key={hour} className="relative" style={{ height: HOUR_HEIGHT }}>
                  <span className="absolute -translate-y-1/2 pr-1 text-right text-sm font-medium tabular-nums text-foreground/90">
                    {`${String(hour).padStart(2, "0")}:00`}
                  </span>
                </div>
              ))}
            </div>

            {days.map((day) => {
              const placed = placedByDay.get(day.key) ?? [];
              const isOver = drop?.dayKey === day.key;

              return (
                <div
                  key={day.key}
                  className={`relative min-w-[10rem] flex-1 border-l ${
                    isOver ? "bg-primary/5" : ""
                  }`}
                  style={{ height: TOTAL_HEIGHT }}
                  onDragOver={handleDragOver(day.key)}
                  onDragLeave={handleDragLeave(day.key)}
                  onDrop={handleDrop(day.key)}
                  onClick={handleColumnClick(day.key)}
                >
                  {Array.from({ length: HOURS_PER_DAY - 1 }, (_, index) => (
                    <div
                      key={index}
                      className="absolute inset-x-0 border-t border-muted"
                      style={{ top: (index + 1) * HOUR_HEIGHT }}
                    />
                  ))}

                  {day.isToday && nowMin <= TOTAL_MINUTES && (
                    <div
                      className="pointer-events-none absolute inset-x-0 z-10 bg-red-500/80"
                      style={{
                        top: minutesToPx(nowMin),
                        height: 2,
                      }}
                    />
                  )}

                  {isOver && drop && (
                    <div
                      className="pointer-events-none absolute inset-x-0 z-10 bg-primary"
                      style={{ top: minutesToPx(drop.minutes), height: 2 }}
                    />
                  )}

                  {placed.map((item) => (
                    <Block
                      key={item.key}
                      item={item}
                      draggingId={draggingId}
                      saving={saving}
                      onDragStart={
                        item.kind === "task" && item.task
                          ? (event) => {
                              event.dataTransfer.effectAllowed = "move";
                              event.dataTransfer.setData(
                                "text/plain",
                                item.task!.id,
                              );
                              setDraggingId(item.task!.id);
                              setDrop(null);
                            }
                          : undefined
                      }
                      onDragEnd={() => setDraggingId(null)}
                    />
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {saving && (
        <p className="text-xs text-muted-foreground">Moviendo tarea…</p>
      )}

      {draft && (
        <QuickAddDialog
          open
          onOpenChange={(next) => {
            if (!next) setDraft(null);
          }}
          dayKey={draft.dayKey}
          minutes={draft.minutes}
        />
      )}
    </div>
  );
}

function Block({
  item,
  draggingId,
  saving,
  onDragStart,
  onDragEnd,
}: {
  item: PlacedItem;
  draggingId: string | null;
  saving: boolean;
  onDragStart?: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
}) {
  const rangeLabel = `${labelForMinute(item.startMin)}–${labelForMinute(
    item.endMin,
  )}`;

  if (item.kind === "event" && item.event) {
    return (
      <div
        title="Reunión fija: no se puede arrastrar"
        onClick={(event) => event.stopPropagation()}
        className="absolute cursor-not-allowed overflow-hidden rounded-md border border-blue-200 bg-blue-50 px-1.5 py-1 text-xs dark:border-blue-900 dark:bg-blue-950"
        style={blockStyle(item)}
      >
        <span className="font-medium tabular-nums">{rangeLabel}</span>
        <span className="block truncate">{item.event.title}</span>
      </div>
    );
  }

  if (item.kind === "task" && item.task) {
    const dragging = draggingId === item.task.id;
    return (
      <div
        draggable={!saving}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onClick={(event) => event.stopPropagation()}
        title={item.task.title}
        className={`absolute flex cursor-grab flex-col overflow-hidden rounded-md border border-amber-200 bg-amber-50 px-1.5 py-1 text-xs active:cursor-grabbing dark:border-amber-900 dark:bg-amber-950 ${
          item.done ? "opacity-60" : ""
        } ${dragging ? "opacity-40" : ""}`}
        style={blockStyle(item)}
      >
        <span className="flex items-center gap-1">
          <GripVertical className="size-3 shrink-0 text-muted-foreground" />
          <span className="font-medium tabular-nums">{rangeLabel}</span>
        </span>
        <span className="line-clamp-2 break-words leading-snug">
          {item.task.title}
        </span>
      </div>
    );
  }

  return null;
}

function blockStyle(item: PlacedItem): React.CSSProperties {
  const narrow = item.widthPct < 100;
  return {
    top: item.top,
    height: Math.max(item.height, 22),
    left: narrow ? `calc(${item.leftPct}% + 2px)` : `${item.leftPct}%`,
    width: narrow ? `calc(${item.widthPct}% - 4px)` : `${item.widthPct}%`,
  };
}

function pushItem(buckets: Map<string, Item[]>, dayKey: string, item: Item) {
  const existing = buckets.get(dayKey);
  if (existing) {
    existing.push(item);
  } else {
    buckets.set(dayKey, [item]);
  }
}

/** Coloca solapados lado a lado, como Google Calendar. */
function layoutOverlapping(items: Item[]): PlacedItem[] {
  const placed: PlacedItem[] = [];
  let cluster: Item[] = [];
  let clusterEnd = -1;

  const flush = () => {
    const count = cluster.length;
    const columnEnds: number[] = [];
    for (const item of cluster) {
      let column = columnEnds.findIndex((end) => end <= item.startMin);
      if (column === -1) {
        column = columnEnds.length;
        columnEnds.push(0);
      }
      columnEnds[column] = item.endMin;
      placed.push({
        ...item,
        top: minutesToPx(item.startMin),
        height: minutesToPx(item.endMin - item.startMin),
        leftPct: (column * 100) / count,
        widthPct: 100 / count,
      });
    }
    cluster = [];
  };

  for (const item of items) {
    if (cluster.length > 0 && item.startMin >= clusterEnd) {
      flush();
    }
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.endMin);
  }
  if (cluster.length > 0) flush();

  return placed;
}

function minutesToPx(minutes: number): number {
  return (minutes / MINUTES_PER_HOUR) * HOUR_HEIGHT;
}

function clampMinutes(minutes: number): number {
  return Math.max(0, Math.min(TOTAL_MINUTES, minutes));
}

function labelForMinute(minuteOfDay: number): string {
  const hours = Math.floor(minuteOfDay / MINUTES_PER_HOUR);
  const minutes = minuteOfDay % MINUTES_PER_HOUR;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function minutesFromPointer(event: DragEvent<HTMLDivElement>): number {
  return minutesFromPosition(event.currentTarget, event.clientY);
}

function minutesFromPosition(element: HTMLElement, clientY: number): number {
  const rect = element.getBoundingClientRect();
  const y = clientY - rect.top;
  if (y < 0 || y >= rect.height) return -1;
  const raw = (y / HOUR_HEIGHT) * MINUTES_PER_HOUR;
  const snapped = Math.round(raw / 15) * 15;
  return Math.max(0, Math.min(23 * MINUTES_PER_HOUR, snapped));
}

function localMinutesOfDay(iso: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: DISPLAY_TIMEZONE,
  }).formatToParts(new Date(iso));
  const hours = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minutes = Number(
    parts.find((part) => part.type === "minute")?.value ?? "0",
  );
  return hours * MINUTES_PER_HOUR + minutes;
}

function taskDurationMinutes(task: CalendarTaskItem): number {
  if (task.scheduledEnd) {
    const ms =
      new Date(task.scheduledEnd).getTime() -
      new Date(task.scheduledStart).getTime();
    if (ms > 0) {
      return clampMinutes(Math.max(15, Math.round(ms / 60000)));
    }
  }
  if (task.estimatedMinutes != null && task.estimatedMinutes > 0) {
    return task.estimatedMinutes;
  }
  return DEFAULT_TASK_MINUTES;
}