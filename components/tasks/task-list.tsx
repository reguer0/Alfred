"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TaskFormDialog } from "@/components/tasks/task-form-dialog";
import { TaskRowActions } from "@/components/tasks/task-row-actions";
import { formatDateTime, formatTime } from "@/lib/utils/date";
import type { Task, TaskRecurrence, TaskStatus } from "@/lib/types";

const RECURRENCE_LABELS: Record<TaskRecurrence, string> = {
  DAILY: "Diaria",
  WEEKLY: "Semanal",
  MONTHLY: "Mensual",
};

const STATUS_LABELS: Record<TaskStatus, string> = {
  PENDING: "Pendiente",
  IN_PROGRESS: "En curso",
  AWAITING_VERIFICATION: "Por verificar",
  COMPLETED: "Completada",
  CANCELLED: "Cancelada",
};

const STATUS_BADGE_VARIANTS: Record<TaskStatus, "default" | "secondary" | "outline" | "destructive"> = {
  PENDING: "outline",
  IN_PROGRESS: "default",
  AWAITING_VERIFICATION: "default",
  COMPLETED: "secondary",
  CANCELLED: "destructive",
};

type Filter = "all" | TaskStatus | "overdue";

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: "all", label: "Todas" },
  { value: "PENDING", label: "Pendientes" },
  { value: "IN_PROGRESS", label: "En curso" },
  { value: "overdue", label: "Atrasadas" },
  { value: "COMPLETED", label: "Completadas" },
  { value: "CANCELLED", label: "Canceladas" },
];

export function TaskList({ tasks }: { tasks: Task[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [formOpen, setFormOpen] = useState(false);

  const filtered = useMemo(() => {
    const now = new Date();
    return tasks.filter((task) => {
      if (filter === "all") return true;
      if (filter === "overdue") {
        return (
          (task.status === "PENDING" || task.status === "IN_PROGRESS") &&
          task.deadline !== null &&
          new Date(task.deadline) < now
        );
      }
      return task.status === filter;
    });
  }, [tasks, filter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={filter} onValueChange={(value) => setFilter(value as Filter)}>
          <TabsList>
            {FILTERS.map(({ value, label }) => (
              <TabsTrigger key={value} value={value}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Button onClick={() => setFormOpen(true)}>
          <Plus className="size-4" />
          Añadir tarea
        </Button>
      </div>

      {filtered.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            No hay tareas en esta vista.
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-2">
          {filtered.map((task) => (
            <li key={task.id}>
              <Card>
                <CardContent className="flex items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium">{task.title}</span>
                      <Badge variant={STATUS_BADGE_VARIANTS[task.status]}>
                        {STATUS_LABELS[task.status]}
                      </Badge>
                      {task.priority === "HIGH" && (
                        <Badge variant="destructive">Prioritaria</Badge>
                      )}
                      {task.recurrence && (
                        <Badge variant="outline">
                          {RECURRENCE_LABELS[task.recurrence]}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {task.scheduledStart && (
                        <>
                          {formatDateTime(task.scheduledStart)}
                          {task.scheduledEnd && ` – ${formatTime(task.scheduledEnd)}`}
                          {" · "}
                        </>
                      )}
                      {task.estimatedMinutes && `${task.estimatedMinutes} min estimados`}
                      {task.estimatedMinutes && task.deadline && " · "}
                      {task.deadline && `límite ${formatDateTime(task.deadline)}`}
                    </p>
                  </div>
                  <TaskRowActions task={task} />
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <TaskFormDialog open={formOpen} onOpenChange={setFormOpen} />
    </div>
  );
}
