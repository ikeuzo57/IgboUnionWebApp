// The Union's events happen in St. Louis, so times are shown in its zone whatever the
// server or the visitor's computer is set to.
const ZONE = "America/Chicago";

function parts(iso: string, options: Intl.DateTimeFormatOptions) {
  const formatted = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, ...options }).formatToParts(
    new Date(iso),
  );
  return (type: Intl.DateTimeFormatPartTypes) => formatted.find((p) => p.type === type)?.value ?? "";
}

export function dateBlock(iso: string) {
  const get = parts(iso, { month: "short", day: "2-digit", year: "numeric" });
  return { month: get("month").toUpperCase(), day: get("day"), year: get("year") };
}

export function formatStart(iso: string): string {
  const get = parts(iso, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const date = `${get("weekday")}, ${get("month")} ${get("day")}, ${get("year")}`;
  return `${date} • ${get("hour")}:${get("minute")} ${get("dayPeriod")}`;
}

function localDay(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: ZONE, dateStyle: "short" }).format(
    new Date(iso),
  );
}

export function formatRange(startIso: string, endIso: string): string {
  const end = parts(endIso, { hour: "numeric", minute: "2-digit" });
  const endTime = `${end("hour")}:${end("minute")} ${end("dayPeriod")}`;
  if (localDay(startIso) === localDay(endIso)) {
    return `${formatStart(startIso)} – ${endTime}`;
  }
  return `${formatStart(startIso)} – ${formatStart(endIso)}`;
}

export function formatDay(iso: string): string {
  const get = parts(iso, { month: "short", day: "numeric", year: "numeric" });
  return `${get("month")} ${get("day")}, ${get("year")}`;
}
