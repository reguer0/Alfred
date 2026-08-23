"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api-client";
import {
  datetimeLocalToIso,
  toDatetimeLocalValue,
} from "@/lib/utils/date";
import type { DurationSuggestion } from "@/lib/stats/learned-duration";
import type { Task, TaskPriority, TaskRecurrence } from "@/lib/types";

const PRIORITIES: Array<{ value: TaskPriority; label: string }> = [
  { value: "LOW", label: "Baja" },
  { value: "MEDIUM", label: "Media" },
  { value: "HIGH", label: "Alta" },
];

const RECURRENCES: Array<{ value: TaskRecurrence; label: string }> = [
  { value: "DAILY", label: "Cada día" },
  { value: "WEEKLY", label: "Cada semana" },
  { value: "MONTHLY", label: "Cada mes" },
];

interface TaskFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task?: Task;
}

export function TaskFormDialog({ open, onOpenChange, task }: TaskFormDialogProps) {
  function handleClose() {
    onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) handleClose();
      }}
    >
      {open && (
        <DialogContent
          key={task?.id ?? "new"}
          className="max-h-[90vh] overflow-y-auto sm:max-w-lg"
        >
          <DialogHeader>
            <DialogTitle>{task ? "Editar tarea" : "Nueva tarea"}</DialogTitle>
          </DialogHeader>
          <TaskForm task={task} onClose={handleClose} />
        </DialogContent>
      )}
    </Dialog>
  );
}

interface TaskFormProps {
  task?: Task;
  onClose: () => void;
}

function TaskForm({ task, onClose }: TaskFormProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startValue, setStartValue] = useState(() =>
    toDatetimeLocalValue(task?.scheduledStart)
  );
  const [titleValue, setTitleValue] = useState(task?.title ?? "");
  const [durationValue, setDurationValue] = useState(
    task?.estimatedMinutes != null ? String(task.estimatedMinutes) : ""
  );
  const [suggestion, setSuggestion] = useState<{
    title: string;
    data: DurationSuggestion;
  } | null>(null);

  // Aprendizaje de tiempos (§30): mientras se escribe el título se busca
  // en el historial si suele tardarse más o menos de lo estimado.
  useEffect(() => {
    const trimmed = titleValue.trim();
    if (trimmed.length < 3) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      apiFetch<{ suggestion: DurationSuggestion | null }>(
        `/api/tasks/duration-suggestion?title=${encodeURIComponent(trimmed)}`
      )
        .then((data) => {
          if (!cancelled && data.suggestion) {
            setSuggestion({ title: trimmed, data: data.suggestion });
          }
        })
        .catch(() => {
          // La sugerencia es opcional: si falla, no molesta.
        });
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [titleValue]);

  // Solo se muestra si sigue vigente para el título actual.
  const activeSuggestion =
    suggestion && suggestion.title === titleValue.trim() ? suggestion.data : null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);

    const formData = new FormData(event.currentTarget);
    const payload = {
      title: String(formData.get("title") ?? "").trim(),
      description: String(formData.get("description") ?? "").trim() || null,
      estimatedMinutes: Number(formData.get("estimatedMinutes")) || null,
      priority: String(formData.get("priority") ?? "MEDIUM"),
      recurrence: (() => {
        const raw = String(formData.get("recurrence") ?? "NONE");
        return raw === "NONE" ? null : raw;
      })(),
      scheduledStart: datetimeLocalToIso(String(formData.get("scheduledStart") ?? "")),
      scheduledEnd: datetimeLocalToIso(String(formData.get("scheduledEnd") ?? "")),
      deadline: datetimeLocalToIso(String(formData.get("deadline") ?? "")),
    };

    try {
      if (task) {
        await apiFetch(`/api/tasks/${task.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch("/api/tasks", { method: "POST", body: JSON.stringify(payload) });
      }
      onClose();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Error inesperado");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="title">Título</Label>
        <Input
          id="title"
          name="title"
          value={titleValue}
          onChange={(event) => setTitleValue(event.target.value)}
          placeholder="Preparar informe"
          required
          maxLength={200}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Descripción</Label>
        <Textarea
          id="description"
          name="description"
          defaultValue={task?.description ?? ""}
          rows={2}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="estimatedMinutes">Duración estimada (min)</Label>
          <Input
            id="estimatedMinutes"
            name="estimatedMinutes"
            type="number"
            min={1}
            max={1440}
            value={durationValue}
            onChange={(event) => setDurationValue(event.target.value)}
            placeholder="60"
          />
          {activeSuggestion && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>
                En tareas así sueles tardar ~{activeSuggestion.suggestedMinutes} min
                ({activeSuggestion.sampleSize} tareas)
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 px-2 text-xs"
                onClick={() =>
                  setDurationValue(String(activeSuggestion.suggestedMinutes))
                }
              >
                Usar {activeSuggestion.suggestedMinutes}
              </Button>
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="priority">Prioridad</Label>
          <Select name="priority" defaultValue={task?.priority ?? "MEDIUM"}>
            <SelectTrigger id="priority" className="w-full">
              <SelectValue placeholder="Prioridad" />
            </SelectTrigger>
            <SelectContent>
              {PRIORITIES.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="scheduledStart">Empieza</Label>
          <Input
            id="scheduledStart"
            name="scheduledStart"
            type="datetime-local"
            value={startValue}
            onChange={(event) => setStartValue(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="scheduledEnd">Termina</Label>
          <Input
            id="scheduledEnd"
            name="scheduledEnd"
            type="datetime-local"
            min={startValue || undefined}
            defaultValue={toDatetimeLocalValue(task?.scheduledEnd)}
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="deadline">Deadline</Label>
        <Input
          id="deadline"
          name="deadline"
          type="datetime-local"
          min={startValue || undefined}
          defaultValue={toDatetimeLocalValue(task?.deadline)}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="recurrence">Repetir</Label>
        <Select name="recurrence" defaultValue={task?.recurrence ?? "NONE"}>
          <SelectTrigger id="recurrence" className="w-full">
            <SelectValue placeholder="Sin repetición" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="NONE">No repetir</SelectItem>
            {RECURRENCES.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Guardando…" : task ? "Guardar cambios" : "Crear tarea"}
        </Button>
      </DialogFooter>
    </form>
  );
}
