import { expect, test } from "vitest";

import { passwordProblem } from "@/lib/password";

test("a long enough matching password has no problem", () => {
  expect(passwordProblem("a long phrase of words", "a long phrase of words")).toBeNull();
  expect(passwordProblem("x".repeat(12), "x".repeat(12))).toBeNull();
});

test("fewer than 12 characters is refused", () => {
  expect(passwordProblem("x".repeat(11), "x".repeat(11))).toMatch(/at least 12/);
  expect(passwordProblem("", "")).toMatch(/at least 12/);
});

test("more than 72 bytes is refused, counting bytes rather than characters", () => {
  expect(passwordProblem("x".repeat(72), "x".repeat(72))).toBeNull();
  expect(passwordProblem("x".repeat(73), "x".repeat(73))).toMatch(/too long/);
  // 40 characters, but each is 2 bytes in UTF-8.
  expect(passwordProblem("é".repeat(40), "é".repeat(40))).toMatch(/too long/);
});

test("the two entries must match", () => {
  expect(passwordProblem("x".repeat(12), "y".repeat(12))).toMatch(/do not match/);
});
