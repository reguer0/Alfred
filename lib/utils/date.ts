export const DISPLAY_TIMEZONE = "Europe/Madrid";

const timeFormatter = new Intl.DateTimeFormat("es-ES", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: DISPLAY_TIMEZONE,
});

const dateFormatter = new Intl.DateTimeFormat("es-ES", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: DISPLAY_TIMEZONE,
});

const civilFormatter = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: DISPLAY_TIMEZONE,
});

function civilFormatterIn(tz: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: tz,
  });
}

function civilTimeFormatterIn(tz: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: tz,
  });
}

export function toIsoOrNull(value: Date | string | null | undefined): string | null {
  return value ? new Date(value).toISOString() : null;
}

export function formatTime(iso: string): string {
  return timeFormatter.format(new Date(iso));
}

export function formatTimeIn(iso: string, tz: string): string {
  return new Intl.DateTimeFormat("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: tz,
  }).format(new Date(iso));
}

export function formatDateLong(date: Date): string {
  const formatted = dateFormatter.format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatDateTime(iso: string): string {
  return `${formatDateLong(new Date(iso))} · ${formatTime(iso)}`;
}

export function civilDateKey(iso: string | Date): string {
  return civilFormatter.format(new Date(iso));
}

function civilWeekdayFormatterIn(tz: string): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: tz });
}

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

function tzOffsetMsIn(date: Date, tz: string): number {
  const [y, m, d] = civilFormatterIn(tz)
    .format(date)
    .split("-")
    .map(Number);
  const timeParts = civilTimeFormatterIn(tz).formatToParts(date);
  const get = (type: string) => Number(timeParts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(y, m - 1, d, get("hour") % 24, get("minute"), 0);
  return asUtc - date.getTime();
}

function zonedStartOfDayIn(date: Date, tz: string): Date {
  const civil = civilFormatterIn(tz).format(date);
  const noonUtc = new Date(`${civil}T12:00:00Z`);
  const offset = tzOffsetMsIn(noonUtc, tz);
  return new Date(Date.parse(`${civil}T00:00:00Z`) - offset);
}

export function zonedStartOfDay(date: Date): Date {
  return zonedStartOfDayIn(date, DISPLAY_TIMEZONE);
}

export function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

export function startOfWeek(date: Date): Date {
  return startOfWeekIn(date, DISPLAY_TIMEZONE);
}

export function startOfWeekIn(date: Date, tz: string): Date {
  const dayStart = zonedStartOfDayIn(date, tz);
  const weekdayName = civilWeekdayFormatterIn(tz).format(dayStart);
  const weekday = WEEKDAY_INDEX[weekdayName] ?? 0;
  return addDays(dayStart, -weekday);
}

export function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  const civil = civilDateKey(date);
  const time = civilTimeFormatterIn(DISPLAY_TIMEZONE).format(date);
  return `${civil}T${time}`;
}

export function datetimeLocalToIso(value: string): string | null {
  if (!value) return null;
  // El valor de <input type="datetime-local"> es hora civil naive. Se debe
  // interpretar en la zona de visualización de la app (la misma que usa
  // toDatetimeLocalValue), no en la zona horaria del runtime: usar
  // `new Date(value)` lo haría depender del navegador y descuadraría las
  // horas (y pueda el día) en los avisos de Telegram.
  return localNaiveToUtcIso(value, DISPLAY_TIMEZONE);
}

export function civilDateKeyIn(date: Date, tz: string): string {
  return civilFormatterIn(tz).format(date);
}

/**
 * Fecha destino conservando la hora local que tenía la tarea
 * ("muéveme el informe a mañana"): si no tenía hora, cae a las 09:00.
 */
export function keepTimeOnDay(
  targetDay: string,
  referenceIso: string | null,
  tz: string,
  fallbackTime = "09:00"
): string {
  let hour = fallbackTime.slice(0, 2);
  let minute = fallbackTime.slice(3, 5);

  if (referenceIso) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: tz,
    }).formatToParts(new Date(referenceIso));
    const hh = parts.find((part) => part.type === "hour")?.value;
    const mm = parts.find((part) => part.type === "minute")?.value;
    if (hh && mm) {
      hour = hh;
      minute = mm;
    }
  }

  return `${targetDay}T${hour}:${minute}`;
}

export function localNaiveToUtcIso(localNaive: string, tz: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(localNaive.trim());
  if (!match) {
    throw new Error(`Fecha no válida: ${localNaive}`);
  }

  const [, y, m, d, h = "00", min = "00"] = match;
  const naiveUtc = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(h), Number(min));

  let utc = naiveUtc;
  for (let i = 0; i < 2; i += 1) {
    utc = naiveUtc - tzOffsetMsIn(new Date(utc), tz);
  }

  return new Date(utc).toISOString();
}

export function dayRangeInTz(date: Date, tz: string): { from: string; to: string } {
  const start = zonedStartOfDayIn(date, tz);
  const end = addDays(start, 1);
  return { from: start.toISOString(), to: end.toISOString() };
}
