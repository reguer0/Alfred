import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Hoy",
};

export default function HoyPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Hoy</h1>
        <p className="text-sm text-muted-foreground">
          Vista general de tu día: tarea actual, próximas, reuniones y atrasadas.
        </p>
      </div>

      <section className="rounded-lg border bg-card p-5 text-card-foreground">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Ahora
        </p>
        {/* TODO (MVP 1): tarea actual con progreso, tiempo restante y acciones
            Completar / Pausar (guia.txt §9). */}
        <p className="mt-2 text-sm text-muted-foreground">
          Sin tarea activa en este momento.
        </p>
      </section>

      <section className="rounded-lg border bg-card p-5 text-card-foreground">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Después
        </p>
        {/* TODO (MVP 1): timeline del resto del día. */}
        <p className="mt-2 text-sm text-muted-foreground">
          No hay más elementos planificados para hoy.
        </p>
      </section>

      <section className="rounded-lg border border-destructive/30 bg-card p-5 text-card-foreground">
        <p className="text-xs font-medium uppercase tracking-wider text-destructive">
          Atrasadas
        </p>
        {/* TODO (MVP 1): tareas pendientes con deadline pasado (guia.txt §19). */}
        <p className="mt-2 text-sm text-muted-foreground">Nada atrasado.</p>
      </section>
    </div>
  );
}
