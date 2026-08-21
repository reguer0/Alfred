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

export function formatTime(iso: string): string {
  return timeFormatter.format(new Date(iso));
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

function tzOffsetMsIn(date: Date, tz: string): number {
  const parts = civilTimeFormatterIn(tz).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    get("hour") % 24,
    get("minute"),
    0
  );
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
  const dayStart = zonedStartOfDay(date);
  const weekday = (dayStart.getUTCDay() + 6) % 7;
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
  return new Date(value).toISOString();
}

export function civilDateKeyIn(date: Date, tz: string): string {
  return civilFormatterIn(tz).format(date);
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
