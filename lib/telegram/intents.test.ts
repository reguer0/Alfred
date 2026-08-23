import { describe, expect, it } from "vitest";
import { intentSchema } from "@/lib/telegram/intents";

describe("intentSchema", () => {
  it("acepta una creación de tarea completa", () => {
    const intent = intentSchema.parse({
      action: "create_task",
      title: "Estudiar",
      scheduledStart: "2026-08-22T18:00",
      estimatedMinutes: 60,
      priority: "HIGH",
    });

    expect(intent.action).toBe("create_task");
  });

  it("creación de tarea sin fecha es válida", () => {
    expect(() =>
      intentSchema.parse({ action: "create_task", title: "Comprar pan" })
    ).not.toThrow();
  });

  it("delete_task aplica 'task' por defecto", () => {
    const intent = intentSchema.parse({
      action: "delete_task",
      titleHint: "gimnasio",
    });
    expect(intent).toMatchObject({ action: "delete_task", itemType: "task" });
  });

  it("update_task acepta cambios parciales", () => {
    const intent = intentSchema.parse({
      action: "update_task",
      titleHint: "informe",
      priority: "HIGH",
    });
    expect(intent).toMatchObject({ action: "update_task", priority: "HIGH" });
  });

  it("update_task sin campos a cambiar se rechaza", () => {
    expect(() =>
      intentSchema.parse({ action: "update_task", titleHint: "informe" })
    ).toThrow();
  });

  it("postpone_task exige newStart", () => {
    expect(() =>
      intentSchema.parse({ action: "postpone_task", titleHint: "informe" })
    ).toThrow();
    expect(() =>
      intentSchema.parse({
        action: "postpone_task",
        titleHint: "informe",
        newStart: "2026-08-24",
      })
    ).not.toThrow();
  });

  it("query_tasks admite día opcional", () => {
    const today = intentSchema.parse({ action: "query_tasks" });
    const friday = intentSchema.parse({ action: "query_tasks", day: "2026-08-28" });

    if (today.action === "query_tasks") {
      expect(today.day ?? null).toBeNull();
    }
    if (friday.action === "query_tasks") {
      expect(friday.day).toBe("2026-08-28");
    }
  });

  it("unknown es una acción válida", () => {
    expect(intentSchema.parse({ action: "unknown" }).action).toBe("unknown");
  });

  it("rechaza títulos vacíos", () => {
    expect(() =>
      intentSchema.parse({ action: "create_task", title: "   " })
    ).toThrow();
  });

  it("rechaza fechas que no son locales ingenuas", () => {
    expect(() =>
      intentSchema.parse({
        action: "create_event",
        title: "Reunión",
        startAt: "2026-08-22T18:00:00.000Z",
      })
    ).toThrow();
  });

  it("rechaza acciones desconocidas", () => {
    expect(() => intentSchema.parse({ action: "delete_everything" })).toThrow();
  });
});
