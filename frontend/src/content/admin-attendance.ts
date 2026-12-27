// Wording for the Attendance pages.
import type { AttendanceStatus } from "@/api/types";

export const STATUS_LABELS: Record<AttendanceStatus, string> = { present: "Present", absent: "Absent", excused: "Excused" };
export const STATUS_COLOURS: Record<AttendanceStatus, string> = {
  present: "bg-brand-green-soft text-brand-green-dark",
  excused: "bg-brand-gold-soft text-brand-gold-dark",
  absent: "bg-brand-red-soft text-brand-red",
};
export const NOT_MARKED = "Not marked";

export const SEARCH_MAX = 100;
export const searchFrom = (value: string | undefined) => (value ?? "").trim().slice(0, SEARCH_MAX);

export const FIRST_YEAR = 2000;
export const LAST_YEAR = 2100;
// The year in the address, or null (the API then uses this year).
export function yearFrom(value: string | undefined): number | null {
  const year = Number(value);
  return Number.isInteger(year) && year >= FIRST_YEAR && year <= LAST_YEAR ? year : null;
}

// "Below" in the list: members who attended fewer meetings than this.
export function belowFrom(value: string | undefined): number | null {
  if (value === undefined || value.trim() === "") return null;
  const below = Number(value);
  return Number.isInteger(below) && below >= 0 && below <= 100 ? below : null;
}

export const ATTENDANCE_NOTICES: Record<string, { text: string; good: boolean }> = {
  created: { text: "The meeting was added.", good: true },
  updated: { text: "The meeting was changed.", good: true },
  cancelled: { text: "The meeting was cancelled.", good: true },
  saved: { text: "The register was saved.", good: true },
  corrected: { text: "The status was corrected. The old status and the reason are kept.", good: true },
  changed: { text: "Someone else changed this first, or it cannot be changed now. Nothing was changed; check the page below.", good: false },
  early: { text: "A register can only be taken once the meeting has started.", good: false },
  reason: { text: "Please give a reason.", good: false },
  nothing: { text: "Choose a status for at least one member.", good: false },
  refused: { text: "That could not be saved. Check what was typed (plain text, up to 500 characters for a reason).", good: false },
  failed: { text: "That could not be done. Please try again.", good: false },
};

export const MEETING_ERRORS = {
  missing: "Please give the title, the date and time, and the place.",
  time: "That date and time is not valid. Choose it again.",
  title: "The title and the place can each be up to 120 characters, on one line.",
  refused: "That meeting could not be saved. Check what was typed.",
  failed: "That could not be saved. Please try again.",
  changed: "Someone has marked members at this meeting, so it can no longer be changed.",
} as const;
