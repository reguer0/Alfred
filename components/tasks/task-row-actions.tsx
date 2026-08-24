"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Clock, Pencil, Play, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import { TaskFormDialog } from "@/components/tasks/task-form-dialog";
import type { Task } from "@/lib/types";

interface TaskRowActionsProps {
  task: Task;
}

export function TaskRowActions({ task }: TaskRowActionsProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const isActive = task.status === "PENDING" || task.status === "IN_PROGRESS";

  async function run(action: () => Promise<unknown>) {
    setPending(true);
    try {
      await action();
    } catch (cause) {
      // Sin esto el error queda como promesa rechazada sin tratar y la
      // fila fantasma nunca se refresca.
      window.alert(cause instanceof Error ? cause.message : "Error inesperado");
    } finally {
      router.refresh();
      setPending(false);
    }
  }

  const start = () =>
    run(() =>
      apiFetch(`/api/tasks/${task.id}/actions`, {
        method: "POST",
        body: JSON.stringify({ action: "start" }),
      })
    );

  const complete = () =>
    run(() =>
      apiFetch(`/api/tasks/${task.id}/actions`, {
        method: "POST",
        body: JSON.stringify({ action: "complete" }),
      })
    );

  const cancel = () =>
    run(() =>
      apiFetch(`/api/tasks/${task.id}/actions`, {
        method: "POST",
        body: JSON.stringify({ action: "cancel" }),
      })
    );

  const postpone = () =>
    run(() =>
      apiFetch(`/api/tasks/${task.id}/actions`, {
        method: "POST",
        body: JSON.stringify({ action: "postpone", minutes: 30 }),
      })
    );

  const remove = () => {
    if (!window.confirm(`¿Eliminar definitivamente "${task.title}"?`)) return;
    return run(() => apiFetch(`/api/tasks/${task.id}`, { method: "DELETE" }));
  };

  return (
    <div className="flex items-center gap-1">
      {task.status === "PENDING" && (
        <Button
          size="icon"
          variant="ghost"
          title="Iniciar"
          onClick={start}
          disabled={pending}
        >
          <Play className="size-4 text-primary" />
        </Button>
      )}
      {isActive && (
        <Button
          size="icon"
          variant="ghost"
          title="Completar"
          onClick={complete}
          disabled={pending}
        >
          <Check className="size-4 text-emerald-600" />
        </Button>
      )}
      {isActive && task.scheduledStart && (
        <Button
          size="icon"
          variant="ghost"
          title="Posponer 30 min"
          onClick={postpone}
          disabled={pending}
        >
          <Clock className="size-4" />
        </Button>
      )}
      <Button
        size="icon"
        variant="ghost"
        title="Editar / mover"
        onClick={() => setEditOpen(true)}
        disabled={pending}
      >
        <Pencil className="size-4" />
      </Button>
      {isActive && (
        <Button
          size="icon"
          variant="ghost"
          title="Cancelar tarea"
          onClick={cancel}
          disabled={pending}
        >
          <X className="size-4 text-red-500" />
        </Button>
      )}
      <Button
        size="icon"
        variant="ghost"
        title="Eliminar"
        onClick={remove}
        disabled={pending}
      >
        <Trash2 className="size-4 text-muted-foreground" />
      </Button>

      <TaskFormDialog open={editOpen} onOpenChange={setEditOpen} task={task} />
    </div>
  );
}
