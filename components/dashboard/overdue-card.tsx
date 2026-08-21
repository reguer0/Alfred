"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Clock, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch } from "@/lib/api-client";
import { TaskFormDialog } from "@/components/tasks/task-form-dialog";
import { formatDateTime } from "@/lib/utils/date";
import type { Task } from "@/lib/types";

export function OverdueCard({ tasks }: { tasks: Task[] }) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Task | undefined>(undefined);

  async function run(id: string, action: () => Promise<unknown>) {
    setPendingId(id);
    try {
      await action();
      router.refresh();
    } finally {
      setPendingId(null);
    }
  }

  const complete = (task: Task) =>
    run(
      task.id,
      () =>
        apiFetch(`/api/tasks/${task.id}/actions`, {
          method: "POST",
          body: JSON.stringify({ action: "complete" }),
        })
    );

  const postpone = (task: Task) =>
    run(
      task.id,
      () =>
        apiFetch(`/api/tasks/${task.id}/actions`, {
          method: "POST",
          body: JSON.stringify({ action: "postpone", minutes: 30 }),
        })
    );

  return (
    <Card className="border-destructive/40">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-medium uppercase tracking-wider text-destructive">
          <AlertTriangle className="size-4" />
          Atrasadas ({tasks.length})
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {tasks.map((task) => (
          <div
            key={task.id}
            className="flex flex-wrap items-center gap-3 rounded-md border border-destructive/20 bg-destructive/5 p-3"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{task.title}</p>
              <p className="text-xs text-muted-foreground">
                Límite: {formatDateTime(task.deadline!)}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button
                size="sm"
                variant="outline"
                onClick={() => complete(task)}
                disabled={pendingId === task.id}
              >
                Completar
              </Button>
              <Button
                size="icon"
                variant="ghost"
                title="Posponer 30 min"
                onClick={() => postpone(task)}
                disabled={pendingId === task.id}
              >
                <Clock className="size-4" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                title="Editar / mover"
                onClick={() => setEditing(task)}
                disabled={pendingId === task.id}
              >
                <Pencil className="size-4" />
              </Button>
            </div>
          </div>
        ))}

        <TaskFormDialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(undefined)} task={editing} />
      </CardContent>
    </Card>
  );
}
