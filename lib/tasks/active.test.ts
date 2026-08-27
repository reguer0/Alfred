import { describe, expect, it } from "vitest";
import { isTaskActiveNow } from "./active";
import type { Task } from "@/lib/types";

const NOW = new Date("2026-08-24T22:10:00Z");

function makeTask(overrides: Partial<Task>): Task {
  return {
    id: "task-1",
    userId: "user-1",
    title: "Informe",
    status: "PENDING",
    priority: "MEDIUM",
    recurrence: null,
    parentTaskId: null,
    seriesId: null,
    reminderMinutes: 10,
    remindAtStart: true,
    ...overrides,
  } as Task;
}

describe("isTaskActiveNow", () => {
  it("está en curso cuando la hora de inicio ya llegó y no hay fin", () => {
    const task = makeTask({ scheduledStart: "2026-08-24T22:06:00Z" });

    expect(isTaskActiveNow(task, NOW)).toBe(true);
  });

  it("está en curso dentro de una ventana con fin", () => {
    const task = makeTask({
      scheduledStart: "2026-08-24T22:00:00Z",
      scheduledEnd: "2026-08-24T23:00:00Z",
    });

    expect(isTaskActiveNow(task, NOW)).toBe(true);
  });

  it("no está en curso antes de la hora de inicio", () => {
    const task = makeTask({ scheduledStart: "2026-08-24T23:00:00Z" });

    expect(isTaskActiveNow(task, NOW)).toBe(false);
  });

  it("no está en curso pasado el fin", () => {
    const task = makeTask({
      scheduledStart: "2026-08-24T21:00:00Z",
      scheduledEnd: "2026-08-24T22:00:00Z",
    });

    expect(isTaskActiveNow(task, NOW)).toBe(false);
  });

  it("ignora tareas completadas o canceladas aunque la ventana cubra ahora", () => {
    const completed = makeTask({
      status: "COMPLETED",
      scheduledStart: "2026-08-24T22:06:00Z",
    });
    const cancelled = makeTask({
      status: "CANCELLED",
      scheduledStart: "2026-08-24T22:06:00Z",
    });

    expect(isTaskActiveNow(completed, NOW)).toBe(false);
    expect(isTaskActiveNow(cancelled, NOW)).toBe(false);
  });

  it("una tarea sin hora de inicio nunca está en curso por tiempo", () => {
    const task = makeTask({});

    expect(isTaskActiveNow(task, NOW)).toBe(false);
  });
});
