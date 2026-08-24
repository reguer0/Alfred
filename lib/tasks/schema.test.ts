import { describe, expect, it } from "vitest";
import { createTaskSchema, updateTaskSchema } from "./schema";

const VALID_TASK = {
  title: "Preparar informe",
  priority: "MEDIUM",
};

describe("createTaskSchema", () => {
  it("acepta preferencias de aviso y tarea padre", () => {
    const result = createTaskSchema.safeParse({
      ...VALID_TASK,
      parentTaskId: "0b8b8f6e-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
      reminderMinutes: 30,
      remindAtStart: false,
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.reminderMinutes).toBe(30);
      expect(result.data.remindAtStart).toBe(false);
    }
  });

  it("rechaza un id de padre que no es uuid", () => {
    const result = createTaskSchema.safeParse({
      ...VALID_TASK,
      parentTaskId: "no-es-un-uuid",
    });

    expect(result.success).toBe(false);
  });
});

describe("updateTaskSchema", () => {
  it("acepta ajustar avisos en edición parcial", () => {
    const result = updateTaskSchema.safeParse({
      reminderMinutes: 0,
      remindAtStart: true,
    });

    expect(result.success).toBe(true);
    if (result.success) {
      // El 0 es válido: aviso justo al empezar.
      expect(result.data.reminderMinutes).toBe(0);
    }
  });
});
