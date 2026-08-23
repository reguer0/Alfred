import { describe, expect, it } from "vitest";

import { parseDurationText } from "./duration-parse";

describe("parseDurationText", () => {
  it.each([
    ["30 min", 30],
    ["45 minutos", 45],
    ["1 hora", 60],
    ["2 horas", 120],
    ["media hora", 30],
    ["1 hora y media", 90],
    ["hora y media", 90],
    ["2h y media", 150],
    ["2h 30", 150],
    ["cuarto de hora", 15],
    ["15m", 15],
  ])("%s → %i", (input, expected) => {
    expect(parseDurationText(input)).toBe(expected);
  });

  it.each(["nada", "mañana", "sí"])("no interpreta %s como duración", (input) => {
    expect(parseDurationText(input)).toBeNull();
  });
});
