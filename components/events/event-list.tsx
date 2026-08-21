"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Pencil, Plus, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { apiFetch } from "@/lib/api-client";
import { EventFormDialog } from "@/components/events/event-form-dialog";
import { formatDateTime, formatTime } from "@/lib/utils/date";
import type { Event } from "@/lib/types";

export function EventList({ events }: { events: Event[] }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Event | undefined>(undefined);

  async function run(id: string, action: () => Promise<unknown>) {
    setPendingId(id);
    try {
      await action();
      router.refresh();
    } finally {
      setPendingId(null);
    }
  }

  const cancelEvent = (event: Event) =>
    run(
      event.id,
      () =>
        apiFetch(`/api/events/${event.id}/actions`, {
          method: "POST",
          body: JSON.stringify({ action: "cancel" }),
        })
    );

  const remove = (event: Event) => {
    if (!window.confirm(`¿Eliminar definitivamente "${event.title}"?`)) return;
    return run(event.id, () =>
      apiFetch(`/api/events/${event.id}`, { method: "DELETE" })
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Reuniones y citas a hora fija.
        </p>
        <Button
          onClick={() => {
            setEditing(undefined);
            setFormOpen(true);
          }}
        >
          <Plus className="size-4" />
          Añadir evento
        </Button>
      </div>

      {events.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            No hay eventos.
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-2">
          {events.map((event) => (
            <li key={event.id}>
              <Card>
                <CardContent className="flex items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium">{event.title}</span>
                      {event.status === "CANCELLED" && (
                        <Badge variant="destructive">Cancelado</Badge>
                      )}
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        {formatDateTime(event.startAt)}
                        {` – ${formatTime(event.endAt)}`}
                      </span>
                      {event.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="size-3" />
                          {event.location}
                        </span>
                      )}
                      {event.reminderMinutes !== null && (
                        <span>Aviso {event.reminderMinutes} min antes</span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {event.status === "CONFIRMED" && (
                      <Button
                        size="icon"
                        variant="ghost"
                        title="Cancelar evento"
                        onClick={() => cancelEvent(event)}
                        disabled={pendingId === event.id}
                      >
                        <X className="size-4 text-red-500" />
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Editar"
                      onClick={() => {
                        setEditing(event);
                        setFormOpen(true);
                      }}
                      disabled={pendingId === event.id}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Eliminar"
                      onClick={() => remove(event)}
                      disabled={pendingId === event.id}
                    >
                      <Trash2 className="size-4 text-muted-foreground" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <EventFormDialog open={formOpen} onOpenChange={setFormOpen} event={editing} />
    </div>
  );
}
