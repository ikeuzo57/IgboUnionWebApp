// Officers type and read event times in St. Louis time, whatever zone the server or their own
// computer is in. A date-time field's value looks like "2026-09-01T12:00".
const ZONE = "America/Chicago";
const LOCAL_SHAPE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// The value to put in the field for a stored moment.
export function toZonedInput(iso: string): string {
  const parts = Object.fromEntries(formatter.formatToParts(new Date(iso)).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

// The moment a typed value means, or null when it means none: a malformed value, or an hour the
// clocks skip in spring. An hour that happens twice in autumn means the first of the two.
export function fromZonedInput(value: string): string | null {
  if (!LOCAL_SHAPE.test(value)) return null;
  const asUtc = Date.parse(`${value}:00Z`);
  if (Number.isNaN(asUtc)) return null;
  // St. Louis is five hours behind UTC in summer and six in winter.
  for (const hours of [5, 6]) {
    const iso = new Date(asUtc + hours * 3_600_000).toISOString();
    if (toZonedInput(iso) === value) return iso;
  }
  return null;
}
