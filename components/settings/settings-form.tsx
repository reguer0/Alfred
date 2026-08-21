"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { apiFetch } from "@/lib/api-client";
import type { UserSettings } from "@/lib/types";

const TIMEZONES = [
  { value: "Europe/Madrid", label: "España (Madrid)" },
  { value: "Atlantic/Canary", label: "España (Canarias)" },
  { value: "Europe/Lisbon", label: "Portugal (Lisboa)" },
  { value: "Europe/Paris", label: "Francia (París)" },
  { value: "Europe/Berlin", label: "Alemania (Berlín)" },
  { value: "Europe/London", label: "Reino Unido (Londres)" },
  { value: "America/New_York", label: "EE. UU. (Nueva York)" },
  { value: "America/Los_Angeles", label: "EE. UU. (Los Ángeles)" },
  { value: "America/Mexico_City", label: "México (CDMX)" },
  { value: "America/Bogota", label: "Colombia (Bogotá)" },
  { value: "America/Argentina/Buenos_Aires", label: "Argentina (Buenos Aires)" },
  { value: "UTC", label: "UTC" },
];

interface SettingsFormProps {
  initial: UserSettings;
}

export function SettingsForm({ initial }: SettingsFormProps) {
  const router = useRouter();
  const [timezone, setTimezone] = useState(initial.timezone);
  const [briefingEnabled, setBriefingEnabled] = useState(initial.dailyBriefingEnabled);
  const [briefingTime, setBriefingTime] = useState(initial.dailyBriefingTime);
  const [reviewEnabled, setReviewEnabled] = useState(initial.eveningReviewEnabled);
  const [reviewTime, setReviewTime] = useState(initial.eveningReviewTime);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setSaved(false);

    try {
      await apiFetch("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({
          timezone,
          dailyBriefingEnabled: briefingEnabled,
          dailyBriefingTime: briefingTime,
          eveningReviewEnabled: reviewEnabled,
          eveningReviewTime: reviewTime,
        }),
      });
      setSaved(true);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Error inesperado");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Zona horaria</CardTitle>
          <CardDescription>
            Alfred la usa para calcular recordatorios y resúmenes diarios.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="max-w-xs space-y-2">
            <Label htmlFor="timezone">Zona horaria</Label>
            <Select name="timezone" value={timezone} onValueChange={setTimezone}>
              <SelectTrigger id="timezone" className="w-full">
                <SelectValue placeholder="Selecciona una zona horaria" />
              </SelectTrigger>
              <SelectContent>
                {TIMEZONES.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Daily Briefing</CardTitle>
          <CardDescription>
            Cada mañana Alfred te resume por Telegram tus tareas atrasadas, las de
            hoy y tus reuniones.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <Label htmlFor="briefing-enabled">Activo</Label>
            <Switch
              id="briefing-enabled"
              checked={briefingEnabled}
              onCheckedChange={setBriefingEnabled}
            />
          </div>
          <div className="max-w-xs space-y-2">
            <Label htmlFor="briefing-time">Hora del resumen</Label>
            <Input
              id="briefing-time"
              type="time"
              value={briefingTime}
              onChange={(event) => setBriefingTime(event.target.value)}
              disabled={!briefingEnabled}
              required={briefingEnabled}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Evening Review</CardTitle>
          <CardDescription>
            Por la noche Alfred repasa el día: qué completaste, qué queda pendiente
            y cuánto tiempo trabajaste.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <Label htmlFor="review-enabled">Activo</Label>
            <Switch
              id="review-enabled"
              checked={reviewEnabled}
              onCheckedChange={setReviewEnabled}
            />
          </div>
          <div className="max-w-xs space-y-2">
            <Label htmlFor="review-time">Hora del repaso</Label>
            <Input
              id="review-time"
              type="time"
              value={reviewTime}
              onChange={(event) => setReviewTime(event.target.value)}
              disabled={!reviewEnabled}
              required={reviewEnabled}
            />
          </div>
        </CardContent>
      </Card>

      {error && <p className="text-sm text-destructive">{error}</p>}
      {saved && !error && (
        <p className="text-sm text-muted-foreground">Configuración guardada.</p>
      )}

      <div className="flex gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Guardando…" : "Guardar cambios"}
        </Button>
      </div>
    </form>
  );
}
