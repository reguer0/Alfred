import { describe, expect, it } from "vitest";
import { intentSchema } from "@/lib/telegram/intents";

describe("intentSchema", () => {
  it("acepta una creación de tarea completa", () => {
    const intent = intentSchema.parse({
      action: "create_task",
      title: "Estudiar",
      scheduledStart: "2026-08-22T18:00",
      estimatedMinutes: 60,
      reminderMinutes: 20,
      remindAtStart: false,
    });

    expect(intent).toMatchObject({
      action: "create_task",
      reminderMinutes: 20,
      remindAtStart: false,
    });
  });

  it("creación de tarea sin preferencias de aviso usa los valores por defecto", () => {
    const intent = intentSchema.parse({
      action: "create_task",
      title: "Comprar pan",
    });
    expect(intent.action).toBe("create_task");
    if (intent.action === "create_task") {
      expect(intent.reminderMinutes ?? null).toBeNull();
      expect(intent.remindAtStart ?? true).toBe(true);
    }
  });

  it("creación de tarea sin fecha es válida", () => {
    expect(() =>
      intentSchema.parse({ action: "create_task", title: "Comprar pan" })
    ).not.toThrow();
  });

  it("cancel_item aplica 'any' por defecto", () => {
    const intent = intentSchema.parse({
      action: "cancel_item",
      titleHint: "reunión con Carlos",
    });
    expect(intent).toMatchObject({ action: "cancel_item", itemType: "any" });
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

  it("acepta query_pending sin campos extra", () => {
    const intent = intentSchema.parse({ action: "query_pending" });
    expect(intent.action).toBe("query_pending");
  });

  it("acepta query_all_tasks sin campos extra", () => {
    const intent = intentSchema.parse({ action: "query_all_tasks" });
    expect(intent.action).toBe("query_all_tasks");
  });

  it("acepta crear tarea con subtareas completas", () => {
    const intent = intentSchema.parse({
      action: "create_task_with_subtasks",
      title: "Estudiar",
      subtasks: [
        { title: "Mates", scheduledStart: "2026-08-24T11:00", estimatedMinutes: 120 },
        { title: "Lógica", scheduledStart: "2026-08-24T13:00", estimatedMinutes: 120 },
      ],
    });
    expect(intent.action).toBe("create_task_with_subtasks");
    if (intent.action === "create_task_with_subtasks") {
      expect(intent.subtasks).toHaveLength(2);
    }
  });

  it("rechaza tarea con subtareas vacía", () => {
    expect(() =>
      intentSchema.parse({
        action: "create_task_with_subtasks",
        title: "Estudiar",
        subtasks: [],
      })
    ).toThrow();
  });

  it("rechaza subtarea sin título", () => {
    expect(() =>
      intentSchema.parse({
        action: "create_task_with_subtasks",
        title: "Estudiar",
        subtasks: [{ scheduledStart: "2026-08-24T11:00" }],
      })
    ).toThrow();
  });

  it("acepta replan_day sin campos extra", () => {
    const intent = intentSchema.parse({ action: "replan_day" });
    expect(intent.action).toBe("replan_day");
  });

  it("acepta plan_day con fecha opcional", () => {
    expect(intentSchema.parse({ action: "plan_day" }).action).toBe("plan_day");
    const withDate = intentSchema.parse({
      action: "plan_day",
      date: "2026-08-25",
    });
    expect(withDate).toMatchObject({ action: "plan_day", date: "2026-08-25" });
  });

  it("rechaza acciones desconocidas", () => {
    expect(() => intentSchema.parse({ action: "delete_everything" })).toThrow();
  });
});
