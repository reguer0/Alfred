import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Configuración",
};

export default function ConfiguracionPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Configuración</h1>
        <p className="text-sm text-muted-foreground">
          Zona horaria, Daily Briefing, Evening Review y notificaciones.
        </p>
      </div>

      {/* TODO (MVP 1): formulario de user_settings (timezone, briefing y review)
          (guia.txt §20 y §22). */}
      <div className="flex h-96 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
        La configuración llegará en el MVP 1.
      </div>
    </div>
  );
}
