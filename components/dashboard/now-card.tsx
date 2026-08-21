"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { apiFetch } from "@/lib/api-client";
import { formatTime } from "@/lib/utils/date";
import type { CurrentTaskInfo } from "@/lib/dashboard/hoy";

export function NowCard({ info }: { info: CurrentTaskInfo }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function complete() {
    setPending(true);
    try {
      await apiFetch(`/api/tasks/${info.task.id}/actions`, {
        method: "POST",
        body: JSON.stringify({ action: "complete" }),
      });
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  const minutesLabel =
    info.minutesLeft >= 60
      ? `${Math.floor(info.minutesLeft / 60)} h ${info.minutesLeft % 60} min`
      : `${info.minutesLeft} min`;

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm font-medium uppercase tracking-wider text-muted-foreground">
            Ahora
          </CardTitle>
          <Badge variant="secondary">{info.task.status === "IN_PROGRESS" ? "En curso" : "Planificada"}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xl font-semibold">{info.task.title}</p>
        <p className="text-sm text-muted-foreground">
          {formatTime(info.task.scheduledStart!)} → {formatTime(info.task.scheduledEnd!)}
        </p>
        <Progress value={info.progress} />
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">
            {minutesLabel} restantes
          </span>
          <Button size="sm" onClick={complete} disabled={pending}>
            <Check className="size-4" />
            Completar
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
