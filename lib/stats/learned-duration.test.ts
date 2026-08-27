import { describe, expect, it } from "vitest";
import { suggestDuration } from "@/lib/stats/learned-duration";
import type { Task } from "@/lib/types";

let seq = 0;

function completedTask(overrides: Partial<Task>): Task {
  return {
    id: `t${(seq += 1)}`,
    userId: "u",
    title: "Informe",
    description: null,
    status: "COMPLETED",
    estimatedMinutes: 60,
    scheduledStart: "2026-08-01T09:00:00Z",
    scheduledEnd: null,
    deadline: null,
    priority: "MEDIUM",
    recurrence: null,
    parentTaskId: null,
    seriesId: null,
    reminderMinutes: null,
    remindAtStart: true,
    createdAt: "2026-08-01T00:00:00Z",
    completedAt: "2026-08-01T10:25:00Z", // 85 min reales
    cancelledAt: null,
    ...overrides,
  };
}

describe("suggestDuration", () => {
  it("sugiere la mediana real cuando se tarda más de lo estimado", () => {
    const suggestion = suggestDuration(
      "informe",
      [
        // 85 min reales frente a 60 estimados
        completedTask({ title: "Informe trimestral Q3" }),
        // 80 min reales frente a 60 estimados
        completedTask({
          title: "Informe trimestral Q3",
          scheduledStart: "2026-08-02T09:00:00Z",
          completedAt: "2026-08-02T10:20:00Z",
        }),
        // 135 min reales frente a 90 estimados
        completedTask({
          title: "Informe de gastos",
          estimatedMinutes: 90,
          scheduledStart: "2026-08-03T09:00:00Z",
          completedAt: "2026-08-03T11:15:00Z",
        }),
      ],
      { minSamples: 3 }
    );

    // Medianas: estimadas [60,60,90] → 60; reales [80,85,135] → 85.
    expect(suggestion).toEqual({
      sampleSize: 3,
      estimatedMinutes: 60,
      suggestedMinutes: 85,
    });
  });

  it("devuelve null si la desviación no es significativa", () => {
    const tasks = [
      completedTask({ completedAt: "2026-08-01T10:05:00Z" }), // 65 min
      completedTask({ completedAt: "2026-08-01T09:55:00Z" }), // 55 min
      completedTask({ completedAt: "2026-08-01T10:00:00Z" }), // 60 min
    ];

    expect(suggestDuration("informe", tasks)).toBeNull();
  });

  it("exige una muestra mínima de tareas completadas parecidas", () => {
    const onlyTwo = [
      completedTask({ title: "Informe ventas" }),
      completedTask({ title: "Informe marketing" }),
    ];

    expect(suggestDuration("informe", onlyTwo)).toBeNull();
  });

  it("solo cruza tareas cuyo título contiene las palabras del texto", () => {
    const unrelated = [
      completedTask({ title: "Compra del mes" }),
      completedTask({ title: "Comprar regalo" }),
      completedTask({ title: "Ir a comprar pan" }),
    ];

    expect(suggestDuration("gimnasio", unrelated)).toBeNull();
  });

  it("ignora textos demasiado cortos para buscar patrones", () => {
    expect(suggestDuration("a b", [])).toBeNull();
  });

  it("descarta mediciones absurdas (sin tiempo o de más de un día)", () => {
    const broken = [
      completedTask({ completedAt: "2026-07-31T09:00:00Z" }), // negativo
      completedTask({
        scheduledStart: "2026-08-02T09:00:00Z",
        completedAt: "2026-08-04T09:00:00Z", // 48 h
      }),
    ];

    expect(suggestDuration("informe", broken)).toBeNull();
  });
});
