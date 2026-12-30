// The date range the Executive Dashboard shows, worked out on the server from the address. Days are
// the Union's days (St. Louis), written YYYY-MM-DD. Pure, so it can be tested on its own.
import { todayInStLouis } from "@/lib/money";

export type Preset = "year" | "30d" | "last-year" | "custom";
export type Range = { preset: Preset; start: string; end: string };

export const PRESETS = [
  { value: "year", label: "This year" },
  { value: "30d", label: "Last 30 days" },
  { value: "last-year", label: "Last year" },
] as const;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const FIRST_DAY = "2000-01-01";
const MAX_SPAN_DAYS = 3660;
// A range may end at most a year ahead (a year's end is a sensible end for "this year").
const MAX_DAYS_AHEAD = 366;

// A real calendar day (2026-02-30 is not one).
function valid(day: string | undefined): day is string {
  if (!day || !DAY.test(day)) return false;
  const [year, month, date] = day.split("-").map(Number);
  const made = new Date(Date.UTC(year, month - 1, date));
  return made.getUTCFullYear() === year && made.getUTCMonth() === month - 1 && made.getUTCDate() === date;
}

function minus(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date - days)).toISOString().slice(0, 10);
}

export function rangeFrom(query: { range?: string; from?: string; to?: string }, today: string = todayInStLouis()): Range {
  const year = Number(today.slice(0, 4));
  if (query.range === "30d") return { preset: "30d", start: minus(today, 29), end: today };
  if (query.range === "last-year") return { preset: "last-year", start: `${year - 1}-01-01`, end: `${year - 1}-12-31` };
  if (valid(query.from) && valid(query.to) && query.from >= FIRST_DAY && query.from <= query.to) {
    const span = (Date.parse(query.to) - Date.parse(query.from)) / 86_400_000;
    const ahead = (Date.parse(query.to) - Date.parse(today)) / 86_400_000;
    if (span <= MAX_SPAN_DAYS && ahead <= MAX_DAYS_AHEAD) return { preset: "custom", start: query.from, end: query.to };
  }
  return { preset: "year", start: `${year}-01-01`, end: today };
}

export const rangeQuery = (range: Range): string => (range.preset === "custom" ? `?from=${range.start}&to=${range.end}` : range.preset === "year" ? "" : `?range=${range.preset}`);

// "Jan 1, 2026 - Jul 15, 2026" as the prototype writes it.
export function rangeText(range: Range): string {
  const show = (day: string) => {
    const [year, month, date] = day.split("-").map(Number);
    return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" }).format(new Date(Date.UTC(year, month - 1, date)));
  };
  return `${show(range.start)} - ${show(range.end)}`;
}

// The points of a line chart in a box, with the lowest and highest value padded so the line never
// touches the edge. One point, or a line that never changes, is placed in the middle.
export function linePoints(values: number[], width: number, height: number, pad = 24): { x: number; y: number }[] {
  if (values.length === 0) return [];
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low || 1;
  return values.map((value, index) => ({
    x: values.length === 1 ? width / 2 : pad + (index * (width - 2 * pad)) / (values.length - 1),
    y: high === low ? height / 2 : height - pad - ((value - low) / span) * (height - 2 * pad),
  }));
}

// Whether the address asked for something this page could not use, so the page can say it fell back
// to this year instead of quietly showing the wrong period.
export function rangeRefused(query: { range?: string; from?: string; to?: string }, range: Range): boolean {
  if (range.preset !== "year") return false;
  return (query.range !== undefined && query.range !== "year") || query.from !== undefined || query.to !== undefined;
}
