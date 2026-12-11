import { expect, test } from "vitest";

import { dateBlock, formatRange, formatStart } from "@/lib/format";

// 18:00 UTC is noon in St. Louis in winter (UTC-6).
const NOON = "2027-01-10T18:00:00Z";

test("formats the start in St. Louis time", () => {
  expect(formatStart(NOON)).toBe("Sun, Jan 10, 2027 • 12:00 PM");
});

test("splits the date block", () => {
  expect(dateBlock(NOON)).toEqual({ month: "JAN", day: "10", year: "2027" });
});

test("uses the St. Louis day, not the UTC day", () => {
  // 03:00 UTC on the 11th is still the evening of the 10th in St. Louis.
  expect(dateBlock("2027-01-11T03:00:00Z").day).toBe("10");
});

test("shows one end time for a same-day event", () => {
  expect(formatRange(NOON, "2027-01-10T22:00:00Z")).toBe("Sun, Jan 10, 2027 • 12:00 PM – 4:00 PM");
});

test("shows both dates for a multi-day event", () => {
  expect(formatRange(NOON, "2027-01-12T22:00:00Z")).toBe(
    "Sun, Jan 10, 2027 • 12:00 PM – Tue, Jan 12, 2027 • 4:00 PM",
  );
});
