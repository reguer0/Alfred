import { describe, expect, it } from "vitest";
import { validatePlanSlots } from "@/lib/planning/validate";
import type { PlanCandidate, PlanEventBlock } from "@/lib/planning/schema";

const DAY = "2026-08-24"; // lunes
const TZ = "Europe/Madrid";

function candidate(overrides: Partial<PlanCandidate>): PlanCandidate {
  return {
    id: "t1",
    title: "Tarea",
    estimatedMinutes: 60,
    deadline: null,
    ...overrides,
  };
}

function event(overrides: Partial<PlanEventBlock>): PlanEventBlock {
  return {
    id: "e1",
    title: "Reunión",
    startAt: "2026-08-24T10:00:00Z",
    endAt: "2026-08-24T11:00:00Z",
    ...overrides,
  };
}

// 12:00 en Madrid (CEST, UTC+2) = 10:00 UTC.
describe("validatePlanSlots", () => {
  it("convierte ranuras válidas en movimientos ordenados por hora", () => {
    const result = validatePlanSlots({
      slots: [
        { taskId: "t2", start: "16:00", durationMinutes: null },
        { taskId: "t1", start: "09:00", durationMinutes: null },
      ],
      candidates: [
        candidate({ id: "t1", title: "Informe", estimatedMinutes: 120 }),
        candidate({ id: "t2", title: "Comprar", estimatedMinutes: 30 }),
      ],
      events: [],
      targetDay: DAY,
      timezone: TZ,
    });

    expect(result.rejected).toEqual([]);
    expect(result.moves.map((move) => move.title)).toEqual(["Informe", "Comprar"]);
    expect(result.moves[0]).toMatchObject({
      newStart: "2026-08-24T07:00:00.000Z", // 09:00 Madrid
      newEnd: "2026-08-24T09:00:00.000Z", // +120 min
    });
    expect(result.unassigned).toEqual([]);
  });

  it("descarta ranuras que chocan con una reunión fija", () => {
    const result = validatePlanSlots({
      slots: [{ taskId: "t1", start: "12:30" }],
      candidates: [candidate({ id: "t1" })],
      events: [event({ startAt: "2026-08-24T10:00:00Z", endAt: "2026-08-24T11:00:00Z" })],
      targetDay: DAY,
      timezone: TZ,
    });

    expect(result.moves).toEqual([]);
    expect(result.rejected[0]?.reason).toContain("Reunión");
    expect(result.unassigned.map((task) => task.id)).toEqual(["t1"]);
  });

  it("descarta solapes entre las propias ranuras propuestas", () => {
    const result = validatePlanSlots({
      slots: [
        { taskId: "t1", start: "09:00", durationMinutes: 60 },
        { taskId: "t2", start: "09:30", durationMinutes: 30 },
      ],
      candidates: [
        candidate({ id: "t1" }),
        candidate({ id: "t2", title: "Otra" }),
      ],
      events: [],
      targetDay: DAY,
      timezone: TZ,
    });

    expect(result.moves).toHaveLength(1);
    expect(result.rejected[0]).toMatchObject({ taskId: "t2" });
  });

  it("rechaza tareas desconocidas y horas fuera del día objetivo", () => {
    const result = validatePlanSlots({
      slots: [
        { taskId: "fantasma", start: "09:00" },
        { taskId: "t1", start: "23:30", durationMinutes: 120 },
      ],
      candidates: [candidate({ id: "t1" })],
      events: [],
      targetDay: DAY,
      timezone: TZ,
    });

    // 23:30 + 2h se sale del día → rechazada.
    expect(result.moves).toEqual([]);
    expect(result.rejected).toHaveLength(2);
  });

  it("aplica duración por defecto cuando ni la IA ni la tarea la traen", () => {
    const result = validatePlanSlots({
      slots: [{ taskId: "t1", start: "09:00", durationMinutes: null }],
      candidates: [candidate({ id: "t1", estimatedMinutes: null })],
      events: [],
      targetDay: DAY,
      timezone: TZ,
      defaultDurationMinutes: 45,
    });

    expect(result.moves[0]).toMatchObject({
      newStart: "2026-08-24T07:00:00.000Z",
      newEnd: "2026-08-24T07:45:00.000Z",
    });
  });

  it("no propone dos veces la misma tarea aunque la IA repita el id", () => {
    const result = validatePlanSlots({
      slots: [
        { taskId: "t1", start: "09:00", durationMinutes: 30 },
        { taskId: "t1", start: "15:00", durationMinutes: 30 },
      ],
      candidates: [candidate({ id: "t1" })],
      events: [],
      targetDay: DAY,
      timezone: TZ,
    });

    expect(result.moves).toHaveLength(1);
  });
});
