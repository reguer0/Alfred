import { describe, expect, it } from "vitest";
import { computeStats } from "@/lib/stats/compute";
import type { Task } from "@/lib/types";

function makeTask(overrides: Partial<Task>): Task {
  return {
    id: "t",
    userId: "u",
    title: "Tarea",
    description: null,
    status: "PENDING",
    kind: "task",sourceTemplateId: null,
    estimatedMinutes: null,
    scheduledStart: null,
    scheduledEnd: null,
    deadline: null,
    priority: "MEDIUM",
    recurrence: null,
    createdAt: "2026-08-01T00:00:00Z",
    completedAt: null,
    cancelledAt: null,
    ...overrides,
  };
}

const NOW = new Date("2026-08-21T10:00:00Z"); // viernes

describe("computeStats", () => {
  it("agrupa completadas por día de la semana actual", () => {
    const stats = computeStats(
      [
        makeTask({
          status: "COMPLETED",
          completedAt: "2026-08-17T09:00:00Z", // lunes
          estimatedMinutes: 60,
        }),
        makeTask({
          status: "COMPLETED",
          completedAt: "2026-08-19T16:00:00Z", // miércoles
          estimatedMinutes: 30,
        }),
        makeTask({
          status: "COMPLETED",
          completedAt: "2026-08-11T09:00:00Z", // semana anterior
        }),
      ],
      NOW,
      "Europe/Madrid"
    );

    const total = stats.week.reduce((sum, day) => sum + day.completed, 0);
    expect(total).toBe(2);
    expect(stats.completedTotal).toBe(3);
  });

  it("mide precisión dentro del 25% de desviación", () => {
    const stats = computeStats(
      [
        makeTask({
          status: "COMPLETED",
          estimatedMinutes: 60,
          scheduledStart: "2026-08-20T09:00:00Z",
          completedAt: "2026-08-20T10:05:00Z", // +5 min → en objetivo
        }),
        makeTask({
          status: "COMPLETED",
          estimatedMinutes: 30,
          scheduledStart: "2026-08-20T12:00:00Z",
          completedAt: "2026-08-20T13:30:00Z", // +30 min → fuera
        }),
      ],
      NOW,
      "Europe/Madrid"
    );

    expect(stats.accuracy).toEqual({ measured: 2, onTarget: 1 });
  });

  it("sin datos reales no inventa precisión", () => {
    const stats = computeStats([makeTask({})], NOW, "Europe/Madrid");
    expect(stats.accuracy).toBeNull();
    expect(stats.realMinutes).toBeNull();
  });
});
