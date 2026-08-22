import { describe, expect, it } from "vitest";
import {
  addDays,
  civilDateKey,
  dayRangeInTz,
  localNaiveToUtcIso,
  startOfWeek,
} from "@/lib/utils/date";

describe("localNaiveToUtcIso", () => {
  it("convierte hora de invierno (CET, UTC+1)", () => {
    const iso = localNaiveToUtcIso("2026-01-15T18:00", "Europe/Madrid");
    expect(iso).toBe("2026-01-15T17:00:00.000Z");
  });

  it("convierte hora de verano (CEST, UTC+2)", () => {
    const iso = localNaiveToUtcIso("2026-08-22T18:00", "Europe/Madrid");
    expect(iso).toBe("2026-08-22T16:00:00.000Z");
  });

  it("asigna medianoche cuando falta la hora", () => {
    const iso = localNaiveToUtcIso("2026-08-22", "Europe/Madrid");
    expect(iso).toBe("2026-08-21T22:00:00.000Z");
  });

  it("rechaza formatos no válidos", () => {
    expect(() => localNaiveToUtcIso("mañana a las 5", "Europe/Madrid")).toThrow();
  });
});

describe("dayRangeInTz", () => {
  it("devuelve el rango completo del día local", () => {
    const { from, to } = dayRangeInTz(new Date("2026-01-15T10:00:00Z"), "Europe/Madrid");
    expect(new Date(from).toISOString()).toBe("2026-01-14T23:00:00.000Z");
    expect(new Date(to).toISOString()).toBe("2026-01-15T23:00:00.000Z");
  });
});

describe("startOfWeek", () => {
  it("empieza en lunes aunque la semana empiece en domingo", () => {
    // 2026-08-23 es domingo; su semana empieca el lunes 17 (hora local).
    const monday = startOfWeek(new Date("2026-08-23T12:00:00Z"));
    expect(civilDateKey(monday)).toBe("2026-08-17");
    expect(civilDateKey(addDays(monday, 1))).toBe("2026-08-18");
  });

  it("empieza en lunes cuando hoy es miércoles", () => {
    const monday = startOfWeek(new Date("2026-08-19T10:00:00Z"));
    expect(civilDateKey(monday)).toBe("2026-08-17");
  });
});
