import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listEvents } from "@/lib/events/service";
import { listTasks } from "@/lib/tasks/service";
import {
  addDays,
  civilDateKey,
  formatDateLong,
  formatTime,
  startOfWeek,
} from "@/lib/utils/date";

export const metadata: Metadata = {
  title: "Calendario",
};

export default async function CalendarioPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const db = await createClient();
  const weekStart = startOfWeek(new Date());
  const weekEnd = addDays(weekStart, 7);

  const [tasks, events] = await Promise.all([
    listTasks(db, user.id, { from: weekStart, to: weekEnd }),
    listEvents(db, user.id, { from: weekStart, to: weekEnd }),
  ]);

  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const todayKey = civilDateKey(new Date());

  const itemsByDay = new Map<string, Array<{ key: string; time: string; title: string; kind: "task" | "event"; done: boolean }>>();

  for (const event of events) {
    if (event.status !== "CONFIRMED") continue;
    const key = civilDateKey(event.startAt);
    const bucket = itemsByDay.get(key) ?? [];
    bucket.push({
      key: `event-${event.id}`,
      time: formatTime(event.startAt),
      title: event.title,
      kind: "event",
      done: false,
    });
    itemsByDay.set(key, bucket);
  }

  for (const task of tasks) {
    if (!task.scheduledStart || task.status === "CANCELLED") continue;
    const key = civilDateKey(task.scheduledStart);
    const bucket = itemsByDay.get(key) ?? [];
    bucket.push({
      key: `task-${task.id}`,
      time: formatTime(task.scheduledStart),
      title: task.title,
      kind: "task",
      done: task.status === "COMPLETED",
    });
    itemsByDay.set(key, bucket);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Calendario</h1>
        <p className="text-sm text-muted-foreground">
          Semana del {formatDateLong(weekStart)} al {formatDateLong(addDays(weekStart, 6))}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        {days.map((day) => {
          const key = civilDateKey(day);
          const items = (itemsByDay.get(key) ?? []).sort((a, b) =>
            a.time.localeCompare(b.time)
          );
          const isToday = key === todayKey;

          return (
            <Card
              key={key}
              className={isToday ? "border-primary ring-1 ring-primary" : ""}
            >
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">
                  {formatDateLong(day).split(",")[0]}
                  <span className="ml-1 text-muted-foreground">
                    {day.getUTCDate()}
                  </span>
                  {isToday && (
                    <Badge className="ml-2" variant="default">
                      Hoy
                    </Badge>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {items.length === 0 ? (
                  <p className="text-xs text-muted-foreground">—</p>
                ) : (
                  items.map((item) => (
                    <div
                      key={item.key}
                      className={`rounded-md border px-2 py-1.5 text-xs ${
                        item.kind === "event"
                          ? "border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950"
                          : "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950"
                      } ${item.done ? "line-through opacity-60" : ""}`}
                    >
                      <span className="font-medium tabular-nums">{item.time}</span>{" "}
                      <span className="truncate">{item.title}</span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
