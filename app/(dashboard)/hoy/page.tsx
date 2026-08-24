import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NowCard } from "@/components/dashboard/now-card";
import { OverdueCard } from "@/components/dashboard/overdue-card";
import { Timeline } from "@/components/dashboard/timeline";
import { UpcomingList } from "@/components/dashboard/upcoming-list";
import { computeHoyState } from "@/lib/dashboard/hoy";
import { getCurrentUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listEvents } from "@/lib/events/service";
import { listTasks } from "@/lib/tasks/service";
import { containerIds } from "@/lib/tasks/tree";
import { getSettings } from "@/lib/settings/service";
import { formatDateLong } from "@/lib/utils/date";

export const metadata: Metadata = {
  title: "Hoy",
};

export default async function HoyPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const db = await createClient();
  const now = new Date();
  const [tasks, events, settings] = await Promise.all([
    listTasks(db, user.id),
    listEvents(db, user.id),
    getSettings(db, user.id),
  ]);
  // Las contenedoras agrupan subtareas; el trabajo real son las hojas.
  const containers = containerIds(tasks);
  const hoy = computeHoyState(
    tasks.filter((task) => !containers.has(task.id)),
    events,
    now
  );

  const hour = Number(
    new Intl.DateTimeFormat("es-ES", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: settings.timezone,
    }).format(now)
  );
  const greeting =
    hour < 7
      ? "Todavía de pie, señor"
      : hour < 13
        ? "Buenos días, señor"
        : hour < 21
          ? "Buenas tardes, señor"
          : "Buenas noches, señor";

  return (
    <div className="space-y-6">
      <div className="page-header flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-heading text-2xl font-semibold tracking-wide">
          {greeting}
        </h1>
        <p className="text-sm text-muted-foreground">
          {formatDateLong(now)} ·{" "}
          {hoy.estimatedMinutesLeft > 0
            ? `${Math.floor(hoy.estimatedMinutesLeft / 60)} h ${hoy.estimatedMinutesLeft % 60} min de trabajo pendiente`
            : "sin trabajo estimado pendiente"}
        </p>
      </div>

      {hoy.current ? (
        <NowCard info={hoy.current} />
      ) : (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium uppercase tracking-wider text-muted-foreground">
              Ahora
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Sin tarea activa en este momento.
            </p>
          </CardContent>
        </Card>
      )}

      {hoy.overdue.length > 0 && <OverdueCard tasks={hoy.overdue} />}

      <UpcomingList items={hoy.upcoming} />

      <Timeline items={hoy.timeline} />
    </div>
  );
}
