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
import { Switch } from "@/components/ui/switch";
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

// "" en un input number significa sin valor; el 0 es válido (aviso justo
// al empezar), así que no se puede usar `|| null`.
function parseOptionalMinutes(raw: FormDataEntryValue | null): number | null {
  const value = String(raw ?? "").trim();
  return value === "" ? null : Number(value);
}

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

  // Atajos de hora de inicio; el campo sigue siendo editable a mano para
  // cualquier otra hora. Vacío = tarea sin hora.
  function setStartPreset(preset: "now" | "1h" | "tomorrow" | "clear") {
    if (preset === "clear") {
      setStartValue("");
      return;
    }
    const now = new Date();
    let target = now;
    if (preset === "1h") {
      target = new Date(now.getTime() + 60 * 60_000);
    } else if (preset === "tomorrow") {
      target = new Date(now);
      target.setDate(target.getDate() + 1);
      target.setHours(9, 0, 0, 0);
    }
    setStartValue(toDatetimeLocalValue(target.toISOString()));
  }
  const [titleValue, setTitleValue] = useState(task?.title ?? "");
  const [durationValue, setDurationValue] = useState(
    task?.estimatedMinutes != null ? String(task.estimatedMinutes) : ""
  );
  const [suggestion, setSuggestion] = useState<{
    title: string;
    data: DurationSuggestion;
  } | null>(null);
  const [remindAtStart, setRemindAtStart] = useState(task?.remindAtStart ?? true);
  // Candidatas a ser tarea padre: solo al crear (una subtarea nace con padre,
  // como en Telegram) y nunca otra subtarea, para mantener un solo nivel.
  const [parentOptions, setParentOptions] = useState<Task[]>([]);

  useEffect(() => {
    if (task) {
      return;
    }

    let cancelled = false;
    apiFetch<Task[]>("/api/tasks")
      .then((tasks) => {
        if (!cancelled) {
          setParentOptions(
            tasks.filter(
              (candidate) =>
                !candidate.parentTaskId &&
                candidate.status !== "COMPLETED" &&
                candidate.status !== "CANCELLED"
            )
          );
        }
      })
      .catch(() => {
        // La lista de padres es opcional: si falla, se crea sin padre.
      });

    return () => {
      cancelled = true;
    };
  }, [task]);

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
    const parentRaw = String(formData.get("parentTaskId") ?? "");
    const payload = {
      title: String(formData.get("title") ?? "").trim(),
      description: String(formData.get("description") ?? "").trim() || null,
      estimatedMinutes: parseOptionalMinutes(formData.get("estimatedMinutes")),
      priority: String(formData.get("priority") ?? "MEDIUM"),
      recurrence: (() => {
        const raw = String(formData.get("recurrence") ?? "NONE");
        return raw === "NONE" ? null : raw;
      })(),
      scheduledStart: datetimeLocalToIso(String(formData.get("scheduledStart") ?? "")),
      scheduledEnd: datetimeLocalToIso(String(formData.get("scheduledEnd") ?? "")),
      deadline: datetimeLocalToIso(String(formData.get("deadline") ?? "")),
      reminderMinutes: parseOptionalMinutes(formData.get("reminderMinutes")),
      remindAtStart,
      // El padre solo se asigna al crear; cambiarlo después no está soportado.
      ...(task ? {} : { parentTaskId: parentRaw === "NONE" ? null : parentRaw || null }),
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

      {!task && (
        <div className="space-y-2">
          <Label htmlFor="parentTaskId">Tarea padre (opcional)</Label>
          <Select name="parentTaskId" defaultValue="NONE">
            <SelectTrigger id="parentTaskId" className="w-full">
              <SelectValue placeholder="Sin tarea padre" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="NONE">Tarea independiente</SelectItem>
              {parentOptions.map((candidate) => (
                <SelectItem key={candidate.id} value={candidate.id}>
                  {candidate.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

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
          <div className="flex items-baseline justify-between gap-2">
            <Label htmlFor="scheduledStart">Empieza</Label>
            <div className="flex items-center gap-1">
              {(
                [
                  ["now", "Ahora"],
                  ["1h", "En 1 h"],
                  ["tomorrow", "Mañana 9:00"],
                  ["clear", "Sin hora"],
                ] as const
              ).map(([preset, label]) => (
                <Button
                  key={preset}
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs text-muted-foreground"
                  onClick={() => setStartPreset(preset)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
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

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="reminderMinutes">Aviso previo (min antes)</Label>
          <Input
            id="reminderMinutes"
            name="reminderMinutes"
            type="number"
            min={0}
            max={10080}
            defaultValue={task?.reminderMinutes ?? ""}
            placeholder="10"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="remindAtStart">Al empezar</Label>
          <div className="flex h-9 items-center justify-between gap-3 rounded-md border border-input bg-input/30 px-3 text-sm">
            Avisar al empezar
            <Switch
              id="remindAtStart"
              checked={remindAtStart}
              onCheckedChange={setRemindAtStart}
            />
          </div>
        </div>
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
