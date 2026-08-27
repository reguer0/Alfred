import { describe, expect, it } from "vitest";
import { computeHoyState } from "@/lib/dashboard/hoy";
import type { Event, Task } from "@/lib/types";

function makeTask(overrides: Partial<Task>): Task {
  return {
    id: "t",
    userId: "u",
    title: "Tarea",
    description: null,
    status: "PENDING",
    estimatedMinutes: null,
    scheduledStart: null,
    scheduledEnd: null,
    deadline: null,
    priority: "MEDIUM",
    recurrence: null,
    parentTaskId: null,
    seriesId: null,
    reminderMinutes: null,
    remindAtStart: true,
    createdAt: "2026-08-21T00:00:00Z",
    completedAt: null,
    cancelledAt: null,
    ...overrides,
  };
}

const NOW = new Date("2026-08-21T10:00:00Z");

describe("computeHoyState", () => {
  it("detecta la tarea en curso y sus minutos restantes", () => {
    const current = computeHoyState(
      [
        makeTask({
          id: "a",
          status: "IN_PROGRESS",
          title: "Informe",
          scheduledStart: "2026-08-21T09:00:00Z",
          scheduledEnd: "2026-08-21T11:00:00Z",
        }),
      ],
      [],
      NOW
    );

    expect(current.current?.task.id).toBe("a");
    expect(current.current?.minutesLeft).toBe(60);
  });

  it("detecta como actual una tarea empezada sin hora de fin", () => {
    const hoy = computeHoyState(
      [
        makeTask({
          id: "open",
          scheduledStart: "2026-08-21T09:30:00Z",
        }),
      ],
      [],
      NOW
    );

    expect(hoy.current?.task.id).toBe("open");
    // Sin fin no hay progreso ni minutos restantes calculables.
    expect(hoy.current?.progress).toBeNull();
    expect(hoy.current?.minutesLeft).toBeNull();
  });

  it("cuenta como atrasadas las activas con deadline pasado", () => {
    const hoy = computeHoyState(
      [
        makeTask({ id: "late", deadline: "2026-08-20T00:00:00Z" }),
        makeTask({ id: "ok", deadline: "2026-08-25T00:00:00Z" }),
        makeTask({ id: "done", status: "COMPLETED", deadline: "2026-08-01T00:00:00Z" }),
      ],
      [],
      NOW
    );

    expect(hoy.overdue.map((task) => task.id)).toEqual(["late"]);
  });

  it("suma el trabajo estimado de las tareas activas", () => {
    const hoy = computeHoyState(
      [
        makeTask({ estimatedMinutes: 60 }),
        makeTask({ estimatedMinutes: 30 }),
        makeTask({ estimatedMinutes: 45, status: "COMPLETED" }),
      ],
      [],
      NOW
    );

    expect(hoy.estimatedMinutesLeft).toBe(90);
  });

  it("ordena el timeline por hora de inicio", () => {
    const event: Event = {
      id: "e1",
      userId: "u",
      title: "Reunión",
      description: null,
      startAt: "2026-08-21T12:00:00Z",
      endAt: "2026-08-21T13:00:00Z",
      location: null,
      status: "CONFIRMED",
      reminderMinutes: null,
      remindAtStart: true,
      createdAt: "2026-08-21T00:00:00Z",
    };

    const hoy = computeHoyState(
      [makeTask({ scheduledStart: "2026-08-21T08:00:00Z", scheduledEnd: "2026-08-21T09:00:00Z" })],
      [event],
      NOW
    );

    expect(hoy.timeline[0].type).toBe("task");
    expect(hoy.timeline[1].id).toBe("e1");
  });
});
