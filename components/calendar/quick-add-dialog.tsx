"use client";

import { useState } from "react";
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
import { apiFetch } from "@/lib/api-client";
import {
  DISPLAY_TIMEZONE,
  formatDateLong,
  localNaiveToUtcIso,
} from "@/lib/utils/date";

interface QuickAddDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Día (civil) donde se ha hecho clic. */
  dayKey: string;
  /** Minuto del día (0-1439) donde se ha hecho clic. */
  minutes: number;
}

const MAX_DURATION_MIN = 24 * 60;

/**
 * Creación rápida desde la rejilla: al hacer clic en una hora vacía se abre
 * este diálogo con el inicio fijado a la hora clicada; el usuario elige tarea
 * o reunión, pone el título y la duración (horas y minutos). El fin se calcula
 * automáticamente para que la franja quede bien en el calendario.
 */
export function QuickAddDialog({
  open,
  onOpenChange,
  dayKey,
  minutes,
}: QuickAddDialogProps) {
  const router = useRouter();
  const [kind, setKind] = useState<"task" | "event">("task");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [hoursValue, setHoursValue] = useState("1");
  const [minutesValue, setMinutesValue] = useState("0");

  function handleClose() {
    onOpenChange(false);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);

    const title = String(
      new FormData(event.currentTarget).get("title") ?? "",
    ).trim();

    const durationMin = parseDuration(hoursValue, minutesValue);
    if (durationMin === null || durationMin < 1) {
      setError("Indica una duración mayor que 0 (máx. 24 h).");
      setPending(false);
      return;
    }

    const startIso = localNaiveToUtcIso(
      `${dayKey}T${labelForMinute(minutes)}`,
      DISPLAY_TIMEZONE,
    );
    const endIso = new Date(
      new Date(startIso).getTime() + durationMin * 60_000,
    ).toISOString();

    try {
      if (kind === "task") {
        await apiFetch("/api/tasks", {
          method: "POST",
          body: JSON.stringify({
            title,
            description: null,
            estimatedMinutes: durationMin,
            scheduledStart: startIso,
            scheduledEnd: endIso,
            deadline: null,
            priority: "MEDIUM",
            recurrence: null,
            reminderMinutes: null,
            remindAtStart: true,
            parentTaskId: null,
            source: "calendar",
          }),
        });
      } else {
        await apiFetch("/api/events", {
          method: "POST",
          body: JSON.stringify({
            title,
            description: null,
            startAt: startIso,
            endAt: endIso,
            location: null,
            reminderMinutes: null,
            remindAtStart: true,
          }),
        });
      }
      handleClose();
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Error inesperado");
    } finally {
      setPending(false);
    }
  }

  const startLabel = `${formatDateLong(
    new Date(`${dayKey}T12:00:00Z`),
  )} · ${labelForMinute(minutes)}`;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) handleClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nuevo en el calendario</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant={kind === "task" ? "default" : "outline"}
              onClick={() => setKind("task")}
            >
              Tarea
            </Button>
            <Button
              type="button"
              variant={kind === "event" ? "default" : "outline"}
              onClick={() => setKind("event")}
            >
              Reunión
            </Button>
          </div>

          <div className="space-y-2">
            <Label htmlFor="quick-title">
              {kind === "task" ? "Título de la tarea" : "Título de la reunión"}
            </Label>
            <Input
              id="quick-title"
              name="title"
              autoFocus
              required
              maxLength={200}
              placeholder={
                kind === "task" ? "Preparar informe" : "Reunión con Carlos"
              }
            />
          </div>

          <div className="space-y-2">
            <Label>Empieza</Label>
            <p className="rounded-md border bg-input/30 px-3 py-2 text-sm font-medium tabular-nums">
              {startLabel}
            </p>
          </div>

          <div className="space-y-2">
            <Label>Duración</Label>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={0}
                  max={24}
                  value={hoursValue}
                  onChange={(event) => setHoursValue(event.target.value)}
                  className="tabular-nums"
                  aria-label="Horas de duración"
                />
                <span className="text-sm text-muted-foreground">h</span>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={0}
                  max={59}
                  value={minutesValue}
                  onChange={(event) => setMinutesValue(event.target.value)}
                  className="tabular-nums"
                  aria-label="Minutos de duración"
                />
                <span className="text-sm text-muted-foreground">min</span>
              </div>
            </div>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={handleClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending
                ? "Guardando…"
                : kind === "task"
                  ? "Crear tarea"
                  : "Crear reunión"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function labelForMinute(minuteOfDay: number): string {
  const hours = Math.floor(minuteOfDay / 60);
  const mins = minuteOfDay % 60;
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

function parseDuration(
  hoursRaw: string,
  minutesRaw: string,
): number | null {
  const hours = Number(hoursRaw);
  const mins = Number(minutesRaw);
  if (!Number.isInteger(hours) || !Number.isInteger(mins)) return null;
  if (hours < 0 || mins < 0 || mins > 59) return null;
  const total = hours * 60 + mins;
  if (total < 1 || total > MAX_DURATION_MIN) return null;
  return total;
}