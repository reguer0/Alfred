"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GripVertical } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { civilDateKey, formatTime, toDatetimeLocalValue } from "@/lib/utils/date";
import type { TaskStatus } from "@/lib/types";

export interface CalendarTaskItem {
  id: string;
  title: string;
  scheduledStart: string;
  status: TaskStatus;
}

export interface CalendarEventItem {
  id: string;
  title: string;
  startAt: string;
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

type Item =
  | { kind: "task"; key: string; time: string; done: boolean; task: CalendarTaskItem }
  | { kind: "event"; key: string; time: string; event: CalendarEventItem };

/**
 * Semana con arrastrar y soltar: las tareas se pueden mover de día
 * manteniendo su hora; el movimiento pasa por la acción "move", que
 * cancela los recordatorios pendientes para que se reprogramen solos
 * desde la base de datos. Las reuniones fijas no se mueven (§24).
 */
export function WeekCalendar({ days, tasks, events }: WeekCalendarProps) {
  const router = useRouter();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const itemsByDay = new Map<string, Item[]>();

  for (const event of events) {
    const bucket = itemsByDay.get(civilDateKey(event.startAt)) ?? [];
    bucket.push({
      kind: "event",
      key: `event-${event.id}`,
      time: formatTime(event.startAt),
      event,
    });
    itemsByDay.set(civilDateKey(event.startAt), bucket);
  }

  for (const task of tasks) {
    const bucket = itemsByDay.get(civilDateKey(task.scheduledStart)) ?? [];
    bucket.push({
      kind: "task",
      key: `task-${task.id}`,
      time: formatTime(task.scheduledStart),
      done: task.status === "COMPLETED",
      task,
    });
    itemsByDay.set(civilDateKey(task.scheduledStart), bucket);
  }

  for (const items of itemsByDay.values()) {
    items.sort((a, b) => a.time.localeCompare(b.time));
  }

  async function dropTaskOnDay(dayKey: string) {
    const task = tasks.find((candidate) => candidate.id === draggingId);
    setDraggingId(null);
    setOverKey(null);

    if (!task || civilDateKey(task.scheduledStart) === dayKey) {
      return;
    }

    // Conserva la hora tal y como la ve el usuario y cambia solo el día.
    const timePart = toDatetimeLocalValue(task.scheduledStart).split("T")[1];

    setError(null);
    setSaving(true);
    try {
      await apiFetch(`/api/tasks/${task.id}/actions`, {
        method: "POST",
        body: JSON.stringify({ action: "move", newStart: `${dayKey}T${timePart}` }),
      });
      router.refresh();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No se pudo mover la tarea"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Arrastra una tarea a otro día para replanificarla (conserva la hora).
        Los recordatorios pendientes se re-agendan automáticamente.
      </p>

      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {days.map((day) => {
          const items = itemsByDay.get(day.key) ?? [];
          const highlighted = overKey === day.key;

          return (
            <Card
              key={day.key}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setOverKey(day.key);
              }}
              onDragLeave={() => setOverKey((key) => (key === day.key ? null : key))}
              onDrop={(event) => {
                event.preventDefault();
                void dropTaskOnDay(day.key);
              }}
              className={`transition-colors ${
                day.isToday ? "border-primary ring-1 ring-primary" : ""
              } ${highlighted ? "border-dashed ring-2 ring-primary/60" : ""}`}
            >
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">
                  {day.label}
                  <span className="ml-1 text-muted-foreground">{day.dayNumber}</span>
                  {day.isToday && (
                    <Badge className="ml-2" variant="default">
                      Hoy
                    </Badge>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {items.length === 0 ? (
                  <p
                    className={`rounded-md border border-dashed px-2 py-3 text-center text-xs text-muted-foreground ${
                      highlighted ? "border-primary/60" : ""
                    }`}
                  >
                    Suelta aquí
                  </p>
                ) : (
                  items.map((item) =>
                    item.kind === "event" ? (
                      <div
                        key={item.key}
                        title="Reunión fija: no se puede arrastrar"
                        className="cursor-not-allowed rounded-md border border-blue-200 bg-blue-50 px-2 py-1.5 text-xs dark:border-blue-900 dark:bg-blue-950"
                      >
                        <span className="font-medium tabular-nums">
                          {item.time}
                        </span>{" "}
                        <span className="truncate">{item.event.title}</span>
                      </div>
                    ) : (
                      <div
                        key={item.key}
                        draggable={!saving}
                        onDragStart={(event) => {
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/plain", item.task.id);
                          setDraggingId(item.task.id);
                        }}
                        onDragEnd={() => setDraggingId(null)}
                        className={`flex cursor-grab items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs active:cursor-grabbing dark:border-amber-900 dark:bg-amber-950 ${
                          item.done ? "line-through opacity-60" : ""
                        } ${
                          draggingId === item.task.id ? "opacity-40" : ""
                        }`}
                      >
                        <GripVertical className="size-3 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1">
                          <span className="font-medium tabular-nums">
                            {item.time}
                          </span>{" "}
                          <span className="break-words">{item.task.title}</span>
                        </span>
                      </div>
                    )
                  )
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {saving && (
        <p className="text-xs text-muted-foreground">Moviendo tarea…</p>
      )}
    </div>
  );
}
