import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  WeekCalendar,
  type CalendarDayInfo,
} from "@/components/calendar/week-calendar";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listEvents } from "@/lib/events/service";
import { listTasks } from "@/lib/tasks/service";
import {
  addDays,
  civilDateKey,
  formatDateLong,
  startOfWeek,
} from "@/lib/utils/date";

export const metadata: Metadata = {
  title: "Calendario",
};

function parseWeekParam(value: string | string[] | undefined): Date {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    // Mediodía UTC para que el ancla no cambie de día en ninguna zona horaria.
    return new Date(`${value}T12:00:00Z`);
  }
  return new Date();
}

export default async function CalendarioPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const { week } = await searchParams;
  const anchor = parseWeekParam(week);

  const db = await createClient();
  const weekStart = startOfWeek(anchor);
  const weekEnd = addDays(weekStart, 7);

  const [tasks, events] = await Promise.all([
    listTasks(db, user.id, { from: weekStart, to: weekEnd }),
    listEvents(db, user.id, { from: weekStart, to: weekEnd }),
  ]);

  const days: CalendarDayInfo[] = Array.from({ length: 7 }, (_, index) => {
    const day = addDays(weekStart, index);
    const key = civilDateKey(day);
    return {
      key,
      label: formatDateLong(day).split(",")[0],
      dayNumber: Number(key.split("-")[2]),
      isToday: key === civilDateKey(new Date()),
    };
  });

  const calendarTasks = tasks
    .filter(
      (task) =>
        task.parentTaskId === null &&
        task.scheduledStart !== null &&
        task.status !== "CANCELLED",
    )
    .map((task) => ({
      id: task.id,
      title: task.title,
      scheduledStart: task.scheduledStart!,
      scheduledEnd: task.scheduledEnd,
      estimatedMinutes: task.estimatedMinutes,
      status: task.status,
    }));

  const calendarEvents = events
    .filter((event) => event.status === "CONFIRMED")
    .map((event) => ({
      id: event.id,
      title: event.title,
      startAt: event.startAt,
      endAt: event.endAt,
    }));

  const previousWeek = `/calendario?week=${civilDateKey(addDays(weekStart, -7))}`;
  const nextWeek = `/calendario?week=${civilDateKey(addDays(weekStart, 7))}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="rounded-lg border bg-card/70 px-3 py-2.5 backdrop-blur-md">
          <h1 className="font-heading page-header text-2xl font-semibold tracking-wide">
            Calendario
          </h1>
          <p className="page-header text-sm text-foreground">
            Semana del {formatDateLong(weekStart)} al{" "}
            {formatDateLong(addDays(weekStart, 6))}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild variant="secondary" size="sm">
            <Link href={previousWeek}>← Anterior</Link>
          </Button>
          <Button asChild variant="default" size="sm">
            <Link href="/calendario">Hoy</Link>
          </Button>
          <Button asChild variant="secondary" size="sm">
            <Link href={nextWeek}>Siguiente →</Link>
          </Button>
        </div>
      </div>

      <WeekCalendar
        days={days}
        tasks={calendarTasks}
        events={calendarEvents}
      />
    </div>
  );
}
