import { describe, expect, it } from "vitest";
import { buildReplanProposal } from "@/lib/replan/plan";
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

function makeEvent(overrides: Partial<Event>): Event {
  return {
    id: "e",
    userId: "u",
    title: "Evento",
    description: null,
    startAt: "2026-08-21T17:00:00Z",
    endAt: "2026-08-21T18:00:00Z",
    location: null,
    status: "CONFIRMED",
    reminderMinutes: 10,
    remindAtStart: true,
    createdAt: "2026-08-21T00:00:00Z",
    ...overrides,
  };
}

// Escenario de la guía §23: el proyecto se ha pasado 40 minutos.
const NOW = new Date("2026-08-21T16:40:00Z");

describe("buildReplanProposal", () => {
  it("detecta el retraso de la tarea en curso y recoloca el resto en cadena", () => {
    const proposal = buildReplanProposal(
      [
        makeTask({
          id: "proyecto",
          title: "Proyecto",
          status: "IN_PROGRESS",
          scheduledStart: "2026-08-21T14:00:00Z",
          scheduledEnd: "2026-08-21T16:00:00Z",
        }),
        makeTask({
          id: "gimnasio",
          title: "Gimnasio",
          scheduledStart: "2026-08-21T16:00:00Z",
          scheduledEnd: "2026-08-21T17:00:00Z",
        }),
        makeTask({
          id: "compra",
          title: "Compra",
          scheduledStart: "2026-08-21T17:00:00Z",
          scheduledEnd: "2026-08-21T17:30:00Z",
        }),
        makeTask({
          id: "estudiar",
          title: "Estudiar",
          scheduledStart: "2026-08-21T18:00:00Z",
          scheduledEnd: "2026-08-21T19:00:00Z",
        }),
      ],
      [],
      NOW
    );

    expect(proposal.delayMinutes).toBe(40);
    expect(proposal.currentTaskId).toBe("proyecto");
    expect(proposal.moves.map((move) => move.taskId)).toEqual([
      "gimnasio",
      "compra",
      "estudiar",
    ]);
    expect(proposal.moves[0]).toMatchObject({
      newStart: "2026-08-21T16:40:00.000Z",
      newEnd: "2026-08-21T17:40:00.000Z",
    });
    expect(proposal.moves[1]).toMatchObject({
      newStart: "2026-08-21T17:40:00.000Z",
      newEnd: "2026-08-21T18:10:00.000Z",
    });
    expect(proposal.moves[2]).toMatchObject({
      newStart: "2026-08-21T18:10:00.000Z",
      newEnd: "2026-08-21T19:10:00.000Z",
    });
  });

  it("nunca mueve las reuniones fijas: coloca las tareas justo después (§24)", () => {
    const proposal = buildReplanProposal(
      [
        makeTask({
          id: "a",
          title: "A",
          scheduledStart: "2026-08-21T18:30:00Z",
          scheduledEnd: "2026-08-21T19:00:00Z",
        }),
        makeTask({
          id: "b",
          title: "B",
          scheduledStart: "2026-08-21T19:00:00Z",
          scheduledEnd: "2026-08-21T19:30:00Z",
        }),
      ],
      [makeEvent({ id: "reunion", title: "Reunión" })],
      NOW
    );

    // A choca con la reunión 17:00–18:00 y pasa justo después; B le sigue.
    expect(proposal.eventsKept.map((event) => event.id)).toEqual(["reunion"]);
    expect(proposal.moves[0]).toMatchObject({
      taskId: "a",
      newStart: "2026-08-21T18:00:00.000Z",
      newEnd: "2026-08-21T18:30:00.000Z",
    });
    expect(proposal.moves[1]).toMatchObject({
      taskId: "b",
      newStart: "2026-08-21T18:30:00.000Z",
      newEnd: "2026-08-21T19:00:00.000Z",
    });
  });

  it("no propone cambios si la planificación ya es válida", () => {
    const proposal = buildReplanProposal(
      [
        makeTask({
          id: "x",
          title: "X",
          scheduledStart: "2026-08-21T10:05:00Z",
          scheduledEnd: "2026-08-21T10:35:00Z",
        }),
        makeTask({
          id: "y",
          title: "Y",
          scheduledStart: "2026-08-21T10:35:00Z",
          scheduledEnd: "2026-08-21T11:05:00Z",
        }),
      ],
      [],
      new Date("2026-08-21T10:03:00Z")
    );

    expect(proposal.moves).toEqual([]);
    expect(proposal.delayMinutes).toBe(0);
  });

  it("redondea el inicio hacia arriba a múltiplos de 5 minutos", () => {
    const proposal = buildReplanProposal(
      [
        makeTask({
          id: "a",
          title: "A",
          scheduledStart: "2026-08-21T12:00:00Z",
          estimatedMinutes: 30,
        }),
      ],
      [],
      new Date("2026-08-21T11:02:00Z")
    );

    expect(proposal.moves[0]?.newStart).toBe("2026-08-21T11:05:00.000Z");
  });

  it("trata como en curso la tarea pendiente cuya ventana cubre ahora", () => {
    const proposal = buildReplanProposal(
      [
        makeTask({
          id: "actual",
          title: "Actual",
          scheduledStart: "2026-08-21T09:00:00Z",
          scheduledEnd: "2026-08-21T17:00:00Z",
        }),
        makeTask({
          id: "siguiente",
          title: "Siguiente",
          scheduledStart: "2026-08-21T12:00:00Z",
          estimatedMinutes: 30,
        }),
      ],
      [],
      NOW
    );

    // "Actual" sigue en su ventana, así que no se toca y el resto espera a su fin.
    expect(proposal.currentTaskId).toBe("actual");
    expect(proposal.delayMinutes).toBe(0);
    expect(proposal.moves).toEqual([
      expect.objectContaining({
        taskId: "siguiente",
        newStart: "2026-08-21T17:00:00.000Z",
        newEnd: "2026-08-21T17:30:00.000Z",
      }),
    ]);
  });

  it("ignora las tareas sin hora planificada", () => {
    const proposal = buildReplanProposal(
      [makeTask({ id: "sin_fecha", title: "Sin fecha" })],
      [],
      NOW
    );

    expect(proposal.moves).toEqual([]);
  });

  it("usa la duración estimada cuando falta scheduledEnd", () => {
    const proposal = buildReplanProposal(
      [
        makeTask({
          id: "a",
          title: "A",
          scheduledStart: "2026-08-21T17:00:00Z",
          estimatedMinutes: 45,
        }),
      ],
      [],
      NOW
    );

    expect(proposal.moves[0]).toMatchObject({
      newStart: "2026-08-21T16:40:00.000Z",
      newEnd: "2026-08-21T17:25:00.000Z",
    });
  });
});
