import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Estadísticas",
};

export default function EstadisticasPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Estadísticas</h1>
        <p className="text-sm text-muted-foreground">
          Productividad, precisión de estimaciones y tiempo trabajado.
        </p>
      </div>

      {/* TODO (MVP 2): métricas de completadas/canceladas/atrasadas, tiempo
          estimado vs real y productividad semanal (guia.txt §30). */}
      <div className="flex h-96 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
        Las estadísticas llegarán en el MVP 2.
      </div>
    </div>
  );
}
