import { describe, expect, it } from "vitest";
import { advanceOccurrence, daysInMonth } from "@/lib/tasks/service";
import { occurrencesBetween } from "@/lib/tasks/recurrence";

describe("advanceOccurrence", () => {
  it("DAILY avanza un día", () => {
    const next = advanceOccurrence(new Date("2026-08-22T18:00:00Z"), "DAILY");
    expect(next.toISOString()).toBe("2026-08-23T18:00:00.000Z");
  });

  it("WEEKLY avanza siete días", () => {
    const next = advanceOccurrence(new Date("2026-08-22T18:00:00Z"), "WEEKLY");
    expect(next.toISOString()).toBe("2026-08-29T18:00:00.000Z");
  });

  it("MONTHLY conserva el día del mes", () => {
    const next = advanceOccurrence(new Date("2026-01-15T09:00:00Z"), "MONTHLY");
    expect(next.toISOString()).toBe("2026-02-15T09:00:00.000Z");
  });

  it("MONTHLY ajusta al último día cuando el mes no lo tiene", () => {
    const next = advanceOccurrence(new Date("2026-01-31T09:00:00Z"), "MONTHLY");
    expect(next.toISOString()).toBe("2026-02-28T09:00:00.000Z");
  });

  it("MONTHLY cruza fin de año", () => {
    const next = advanceOccurrence(new Date("2026-12-10T09:00:00Z"), "MONTHLY");
    expect(next.toISOString()).toBe("2027-01-10T09:00:00.000Z");
  });

  it("MONTHLY en año bisiesto", () => {
    const next = advanceOccurrence(new Date("2028-01-31T09:00:00Z"), "MONTHLY");
    expect(next.toISOString()).toBe("2028-02-29T09:00:00.000Z");
  });
});

describe("daysInMonth", () => {
  it("devuelve el número de días del mes", () => {
    expect(daysInMonth(2026, 1)).toBe(28);
    expect(daysInMonth(2028, 1)).toBe(29);
    expect(daysInMonth(2026, 11)).toBe(31);
  });
});

describe("occurrencesBetween", () => {
  const anchor = new Date("2026-08-25T10:00:00Z");
  const from = new Date("2026-08-25T00:00:00Z");
  const to = new Date("2026-08-31T23:59:59Z");

  it("DAILY materializa cada día en la ventana sin incluir el ancla", () => {
    const dates = occurrencesBetween(anchor, "DAILY", from, to);
    expect(dates).toHaveLength(6);
    expect(dates[0].toISOString()).toBe("2026-08-26T10:00:00.000Z");
    expect(dates[dates.length - 1].toISOString()).toBe("2026-08-31T10:00:00.000Z");
  });

  it("WEEKLY devuelve solo las que caen en la ventana", () => {
    const dates = occurrencesBetween(
      anchor,
      "WEEKLY",
      from,
      new Date("2026-09-01T23:59:59Z")
    );
    expect(dates.map((d) => d.toISOString())).toEqual([
      "2026-09-01T10:00:00.000Z",
    ]);
  });

  it("MONTHLY respeta el día del mes", () => {
    const dates = occurrencesBetween(anchor, "MONTHLY", from, to);
    expect(dates.map((d) => d.toISOString())).toEqual([]);
  });
});
