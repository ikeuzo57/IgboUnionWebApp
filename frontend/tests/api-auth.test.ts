import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { get } from "@/services/api";

beforeEach(() => vi.stubEnv("API_INTERNAL_URL", "http://api.test:8000"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function answer(status: number, body: unknown = {}) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

test("a token is sent as a bearer header and the answer is never cached", async () => {
  const fetchMock = answer(200, { id: "x" });

  expect(await get("/me", undefined, "the-token")).toEqual({ id: "x" });

  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe("http://api.test:8000/api/v1/me");
  expect(options.headers.authorization).toBe("Bearer the-token");
  expect(options.cache).toBe("no-store");
});

test("public calls carry no authorization header", async () => {
  const fetchMock = answer(200, []);

  await get("/events");

  expect(fetchMock.mock.calls[0][1].headers.authorization).toBeUndefined();
});

test("a refused token reads as nobody being signed in", async () => {
  answer(401, { detail: "Not authenticated" });

  expect(await get("/me", undefined, "stale")).toBeNull();
});

test("an unavailable API is an error, not a sign-out", async () => {
  answer(503);

  await expect(get("/me", undefined, "t")).rejects.toThrow("503");
});
