import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Calendario",
};

export default function CalendarioPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Calendario</h1>
        <p className="text-sm text-muted-foreground">
          Vista semanal con eventos fijos y tareas planificadas.
        </p>
      </div>

      {/* TODO (MVP 1): vista semanal/diaria con drag & drop para mover tareas
          (guia.txt §8 y §17). */}
      <div className="flex h-96 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
        El calendario llegará en el MVP 1.
      </div>
    </div>
  );
}
