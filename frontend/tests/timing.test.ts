import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { REFUSAL_MIN_MS, padTo } from "@/lib/timing";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("a quick refusal is held until the minimum time has passed", async () => {
  const startedAt = Date.now();
  let done = false;
  const waiting = padTo(startedAt).then(() => (done = true));

  await vi.advanceTimersByTimeAsync(REFUSAL_MIN_MS - 1);
  expect(done).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await waiting;
  expect(done).toBe(true);
});

test("a slow refusal is not delayed further", async () => {
  const startedAt = Date.now();
  vi.setSystemTime(startedAt + REFUSAL_MIN_MS + 500);
  let done = false;

  await padTo(startedAt).then(() => (done = true));

  expect(done).toBe(true);
});
