import type { Metadata } from "next";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { listTasks } from "@/lib/tasks/service";
import { computeStats, type WeekDayStat } from "@/lib/stats/compute";
import { getSettings } from "@/lib/settings/service";
import { DISPLAY_TIMEZONE } from "@/lib/utils/date";

export const metadata: Metadata = {
  title: "Estadísticas",
};

function describeDuration(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = Math.round(totalMinutes % 60);
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}

export default async function EstadisticasPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const [settings, tasks] = await Promise.all([
    getSettings(supabase, user.id),
    listTasks(supabase, user.id),
  ]);

  const stats = computeStats(tasks, new Date(), settings.timezone || DISPLAY_TIMEZONE);
  const maxCompleted = Math.max(1, ...stats.week.map((day) => day.completed));

  const summaryCards = [
    { label: "Pendientes", value: String(stats.pending) },
    { label: "En curso", value: String(stats.inProgress) },
    { label: "Completadas", value: String(stats.completedTotal) },
    { label: "Canceladas", value: String(stats.cancelledTotal) },
    { label: "Atrasadas ahora", value: String(stats.overdueNow) },
  ];

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div>
        <h1 className="font-heading page-header text-2xl font-semibold tracking-wide">Estadísticas</h1>
        <p className="text-sm text-muted-foreground">
          Tu actividad y la precisión de tus estimaciones.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        {summaryCards.map((card) => (
          <Card key={card.label}>
            <CardHeader className="pb-1">
              <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {card.label}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold">{card.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Productividad semanal</CardTitle>
          <p className="text-sm text-muted-foreground">
            Tareas completadas por día esta semana.
          </p>
        </CardHeader>
        <CardContent>
          <div className="flex h-40 items-end gap-3">
            {stats.week.map((day) => (
              <WeekBar key={day.dayKey} day={day} max={maxCompleted} />
            ))}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Tiempo estimado vs real</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p>
              Estimado en tareas completadas:{" "}
              <span className="font-semibold">
                {describeDuration(stats.estimatedMinutes)}
              </span>
            </p>
            <p>
              Tiempo real medido:{" "}
              <span className="font-semibold">
                {stats.realMinutes !== null ? describeDuration(stats.realMinutes) : "sin datos"}
              </span>
            </p>
            <p className="text-muted-foreground">
              El tiempo real se calcula desde el inicio planificado hasta la
              finalización de cada tarea.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Precisión de estimaciones</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {stats.accuracy ? (
              <>
                <p className="text-2xl font-semibold">
                  {Math.round((stats.accuracy.onTarget / stats.accuracy.measured) * 100)}%
                </p>
                <p className="text-muted-foreground">
                  {stats.accuracy.onTarget} de {stats.accuracy.measured} tareas
                  terminadas dentro del 25% del tiempo estimado.
                </p>
              </>
            ) : (
              <p className="text-muted-foreground">
                Completa tareas planificadas con duración estimada para ver tu
                precisión.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function WeekBar({ day, max }: { day: WeekDayStat; max: number }) {
  const heightPercent = day.completed === 0 ? 4 : Math.max(8, (day.completed / max) * 100);

  return (
    <div className="flex flex-1 flex-col items-center gap-2">
      <span className="text-xs font-medium">{day.completed}</span>
      <div
        className="w-full rounded-t bg-primary/80"
        style={{ height: `${heightPercent}%` }}
        aria-hidden
      />
      <span className="text-xs capitalize text-muted-foreground">{day.label}</span>
    </div>
  );
}
