export interface BusyInterval {
  start: number;
  end: number;
}

const DEFAULT_STEP_MS = 5 * 60_000;

/**
 * Busca el primer hueco libre mayor o igual a neededMinutes entre fromMs y
 * untilMs, dada una lista de intervalos ocupados. Devuelve el inicio del
 * hueco en ms de época o null si no cabe. El inicio se redondea hacia
 * arriba a múltiplos de stepMs (5 minutos por defecto).
 */
export function findFirstSlot(
  busy: BusyInterval[],
  fromMs: number,
  untilMs: number,
  neededMinutes: number,
  stepMs: number = DEFAULT_STEP_MS
): number | null {
  let cursor = Math.ceil(fromMs / stepMs) * stepMs;
  if (cursor >= untilMs) return null;

  const neededMs = neededMinutes * 60_000;

  for (const interval of [...busy].sort((a, b) => a.start - b.start)) {
    if (interval.end <= cursor) continue;
    if (interval.start - cursor >= neededMs) {
      return cursor;
    }
    cursor = Math.max(cursor, interval.end);
  }

  if (untilMs - cursor >= neededMs) {
    return cursor;
  }

  return null;
}
