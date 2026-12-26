import { expect, test } from "vitest";

import { formatCents, parseDollars, todayInStLouis } from "@/lib/money";

test.each([
  [0, "$0.00"],
  [5, "$0.05"],
  [833, "$8.33"],
  [10_000, "$100.00"],
  [123_456, "$1,234.56"],
  [-1_163, "-$11.63"],
])("%i cents is %s", (cents, text) => {
  expect(formatCents(cents)).toBe(text);
});

test.each([
  ["", 0],
  ["  ", 0],
  ["25", 2500],
  ["12.5", 1250],
  ["12.50", 1250],
  ["$1,234.56", 123_456],
  ["0.05", 5],
  [" 8.33 ", 833],
])("%j is %i cents", (text, cents) => {
  expect(parseDollars(text)).toBe(cents);
});

test.each(["-5", "1e3", "12.505", "abc", "1.2.3", "12,50,0x", "99999999", "5 dollars", "0x10", ".5", "5."])("%j is not an amount", (text) => {
  expect(parseDollars(text)).toBeNull();
});

test("dollars and cents round-trip without floating point drift", () => {
  for (const cents of [1, 10, 29, 57, 833, 837, 1250, 99_999]) {
    expect(parseDollars(formatCents(cents).replace("$", "").replace(",", ""))).toBe(cents);
  }
  // 0.1 + 0.2 would be 30.000000000000004 in floating point.
  expect(parseDollars("0.10")! + parseDollars("0.20")!).toBe(30);
});

test("today in St. Louis is the Union's date, not UTC's", () => {
  // 03:00 UTC on 1 January is still 31 December in St. Louis.
  expect(todayInStLouis(new Date("2027-01-01T03:00:00Z"))).toBe("2026-12-31");
  expect(todayInStLouis(new Date("2026-07-01T12:00:00Z"))).toBe("2026-07-01");
});
