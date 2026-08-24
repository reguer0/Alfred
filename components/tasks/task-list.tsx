"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TaskFormDialog } from "@/components/tasks/task-form-dialog";
import { TaskRowActions } from "@/components/tasks/task-row-actions";
import { formatDateTime, formatTime } from "@/lib/utils/date";
import { isTaskActiveNow } from "@/lib/tasks/active";
import { subtasksByParent } from "@/lib/tasks/tree";
import type { Task, TaskRecurrence, TaskStatus } from "@/lib/types";

const RECURRENCE_LABELS: Record<TaskRecurrence, string> = {
  DAILY: "Diaria",
  WEEKLY: "Semanal",
  MONTHLY: "Mensual",
};

const STATUS_LABELS: Record<TaskStatus, string> = {
  PENDING: "Pendiente",
  IN_PROGRESS: "En curso",
  COMPLETED: "Completada",
  CANCELLED: "Cancelada",
};

const STATUS_BADGE_VARIANTS: Record<TaskStatus, "default" | "secondary" | "outline" | "destructive"> = {
  PENDING: "outline",
  IN_PROGRESS: "default",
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

function matchesFilter(task: Task, filter: Filter): boolean {
  if (filter === "all") return true;
  if (filter === "overdue") {
    return (
      (task.status === "PENDING" || task.status === "IN_PROGRESS") &&
      task.deadline !== null &&
      new Date(task.deadline) < new Date()
    );
  }
  return task.status === filter;
}

interface ExpandToggle {
  expanded: boolean;
  onToggle: () => void;
  count: number;
}

function TaskCard({ task, expand }: { task: Task; expand?: ExpandToggle }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        {expand && (
          <Button
            size="icon"
            variant="ghost"
            aria-expanded={expand.expanded}
            aria-label={`${expand.expanded ? "Ocultar" : "Mostrar"} ${expand.count} subtarea${expand.count === 1 ? "" : "s"}`}
            title={`${expand.expanded ? "Ocultar" : "Mostrar"} subtareas (${expand.count})`}
            onClick={expand.onToggle}
          >
            {expand.expanded ? (
              <ChevronDown className="size-4" />
            ) : (
              <ChevronRight className="size-4" />
            )}
          </Button>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium">{task.title}</span>
            <Badge variant={STATUS_BADGE_VARIANTS[task.status]}>
              {STATUS_LABELS[task.status]}
            </Badge>
            {task.status === "PENDING" && isTaskActiveNow(task) && (
              <Badge
                variant="default"
                className="gap-1.5"
                title="Su hora de inicio ya llegó: márcala como iniciada si estás con ella"
              >
                <span className="relative flex size-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary-foreground opacity-75" />
                  <span className="relative inline-flex size-2 rounded-full bg-primary-foreground" />
                </span>
                Debería estar en curso
              </Badge>
            )}
            {task.priority === "HIGH" && (
              <Badge variant="destructive">Prioritaria</Badge>
            )}
            {task.recurrence && (
              <Badge variant="outline">
                {RECURRENCE_LABELS[task.recurrence]}
              </Badge>
            )}
            {task.parentTaskId && <Badge variant="outline">Subtarea</Badge>}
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
  );
}

export function TaskList({ tasks }: { tasks: Task[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [formOpen, setFormOpen] = useState(false);
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(new Set());

  // Árbol: los padres van arriba y sus subtareas cuelgan debajo,
  // colapsadas por defecto. Una subtarea huérfana se muestra como fila propia.
  const childrenByParent = useMemo(() => subtasksByParent(tasks), [tasks]);
  const presentIds = useMemo(() => new Set(tasks.map((task) => task.id)), [tasks]);

  const topLevel = useMemo(
    () =>
      tasks.filter(
        (task) => !task.parentTaskId || !presentIds.has(task.parentTaskId)
      ),
    [tasks, presentIds]
  );

  const visibleParents = topLevel.filter((parent) => {
    const children = childrenByParent.get(parent.id) ?? [];
    return (
      matchesFilter(parent, filter) ||
      children.some((child) => matchesFilter(child, filter))
    );
  });

  const toggleExpanded = (id: string) =>
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });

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

      {visibleParents.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            No hay tareas en esta vista.
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-2">
          {visibleParents.map((task) => {
            const visibleChildren = (childrenByParent.get(task.id) ?? []).filter(
              (child) => matchesFilter(child, filter)
            );
            const expanded = expandedIds.has(task.id);

            return (
              <li key={task.id}>
                <TaskCard
                  task={task}
                  expand={
                    visibleChildren.length > 0
                      ? {
                          expanded,
                          onToggle: () => toggleExpanded(task.id),
                          count: visibleChildren.length,
                        }
                      : undefined
                  }
                />
                {expanded && visibleChildren.length > 0 && (
                  <ul className="ml-6 mt-2 space-y-2 border-l pl-4">
                    {visibleChildren.map((child) => (
                      <li key={child.id}>
                        <TaskCard task={child} />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <TaskFormDialog open={formOpen} onOpenChange={setFormOpen} />
    </div>
  );
}
