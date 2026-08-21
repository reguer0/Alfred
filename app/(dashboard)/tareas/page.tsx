import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tareas",
};

export default function TareasPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Tareas</h1>
          <p className="text-sm text-muted-foreground">
            Todas tus tareas y eventos: crear, editar, completar, posponer o cancelar.
          </p>
        </div>
        {/* TODO (MVP 1): botón "+ Añadir" con formulario y creación por lenguaje
            natural (guia.txt §11). */}
      </div>

      <div className="flex h-96 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
        La lista de tareas llegará en el MVP 1.
      </div>
    </div>
  );
}
