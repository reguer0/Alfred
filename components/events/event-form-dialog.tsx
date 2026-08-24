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
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api-client";
import { datetimeLocalToIso, toDatetimeLocalValue } from "@/lib/utils/date";
import type { Event } from "@/lib/types";

interface EventFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  event?: Event;
}

export function EventFormDialog({ open, onOpenChange, event }: EventFormDialogProps) {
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
          key={event?.id ?? "new"}
          className="max-h-[90vh] overflow-y-auto sm:max-w-lg"
        >
          <DialogHeader>
            <DialogTitle>{event ? "Editar evento" : "Nuevo evento"}</DialogTitle>
          </DialogHeader>
          <EventForm event={event} onClose={handleClose} />
        </DialogContent>
      )}
    </Dialog>
  );
}

interface EventFormProps {
  event?: Event;
  onClose: () => void;
}

function EventForm({ event, onClose }: EventFormProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startValue, setStartValue] = useState(() =>
    toDatetimeLocalValue(event?.startAt)
  );
  const [remindAtStart, setRemindAtStart] = useState(event?.remindAtStart ?? true);

  // "" en un input number significa sin valor; el 0 es válido (aviso justo
  // al empezar), así que no se puede usar `|| null`.
  function parseOptionalMinutes(raw: FormDataEntryValue | null): number | null {
    const value = String(raw ?? "").trim();
    return value === "" ? null : Number(value);
  }

  async function handleSubmit(formEvent: React.FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    setPending(true);
    setError(null);

    const formData = new FormData(formEvent.currentTarget);
    const payload = {
      title: String(formData.get("title") ?? "").trim(),
      description: String(formData.get("description") ?? "").trim() || null,
      startAt: datetimeLocalToIso(String(formData.get("startAt") ?? "")),
      endAt: datetimeLocalToIso(String(formData.get("endAt") ?? "")),
      location: String(formData.get("location") ?? "").trim() || null,
      reminderMinutes: parseOptionalMinutes(formData.get("reminderMinutes")),
      remindAtStart,
    };

    try {
      if (event) {
        await apiFetch(`/api/events/${event.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch("/api/events", { method: "POST", body: JSON.stringify(payload) });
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
        <Label htmlFor="event-title">Título</Label>
        <Input
          id="event-title"
          name="title"
          defaultValue={event?.title}
          placeholder="Reunión con Carlos"
          required
          maxLength={200}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="startAt">Empieza</Label>
          <Input
            id="startAt"
            name="startAt"
            type="datetime-local"
            value={startValue}
            onChange={(formEvent) => setStartValue(formEvent.target.value)}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="endAt">Termina</Label>
          <Input
            id="endAt"
            name="endAt"
            type="datetime-local"
            min={startValue || undefined}
            defaultValue={toDatetimeLocalValue(event?.endAt)}
            required
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="location">Lugar</Label>
          <Input
            id="location"
            name="location"
            defaultValue={event?.location ?? ""}
            placeholder="Oficina"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="reminderMinutes">Aviso (min antes)</Label>
          <Input
            id="reminderMinutes"
            name="reminderMinutes"
            type="number"
            min={0}
            max={10080}
            defaultValue={event?.reminderMinutes ?? ""}
            placeholder="10"
          />
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-md border border-input bg-input/30 px-3 py-2 text-sm">
        Avisar al empezar el evento
        <Switch
          id="remindAtStart"
          checked={remindAtStart}
          onCheckedChange={setRemindAtStart}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Descripción</Label>
        <Textarea
          id="description"
          name="description"
          defaultValue={event?.description ?? ""}
          rows={2}
        />
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Guardando…" : event ? "Guardar cambios" : "Crear evento"}
        </Button>
      </DialogFooter>
    </form>
  );
}
