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

const civilTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: DISPLAY_TIMEZONE,
});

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

function tzOffsetMs(date: Date): number {
  const parts = civilTimeFormatter.formatToParts(date);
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

export function zonedStartOfDay(date: Date): Date {
  const civil = civilDateKey(date);
  const noonUtc = new Date(`${civil}T12:00:00Z`);
  const offset = tzOffsetMs(noonUtc);
  return new Date(Date.parse(`${civil}T00:00:00Z`) - offset);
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
  const time = civilTimeFormatter.format(date);
  return `${civil}T${time}`;
}

export function datetimeLocalToIso(value: string): string | null {
  if (!value) return null;
  return new Date(value).toISOString();
}
