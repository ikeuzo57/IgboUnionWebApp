import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { parseEventsQuery } from "@/lib/events-query";
import { ApiError, getEvent, listCategories, listEvents } from "@/services/events";

const fetchMock = vi.fn();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("API_INTERNAL_URL", "http://api:8000");
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("asks the API for the visitor's filters, uncached", async () => {
  fetchMock.mockResolvedValue(json({ items: [], total: 0, limit: 10, offset: 10 }));

  await listEvents(parseEventsQuery({ tab: "past", category: "virtual", q: "yam", period: "this_year", page: "2" }));

  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("http://api:8000/api/v1/events?when=past&limit=10&offset=10&period=this_year&category=virtual&q=yam");
  expect(init.cache).toBe("no-store");
});

test("an event that is not public is null", async () => {
  fetchMock.mockResolvedValue(json({ detail: "Event not found" }, 404));

  expect(await getEvent("0b27e755-7aa5-530d-8125-2f2964535896")).toBeNull();
});

test("a malformed id never reaches the API", async () => {
  expect(await getEvent("../health")).toBeNull();
  expect(await getEvent("-".repeat(36))).toBeNull();
  expect(await getEvent("0b27e755".repeat(4) + "1234")).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

test("a server error becomes an ApiError", async () => {
  fetchMock.mockResolvedValue(json({ detail: "Service unavailable" }, 503));

  await expect(listCategories()).rejects.toMatchObject({ status: 503 });
});

test("an unreachable API becomes an ApiError", async () => {
  fetchMock.mockRejectedValue(new TypeError("fetch failed"));

  await expect(listEvents(parseEventsQuery({}))).rejects.toBeInstanceOf(ApiError);
});

test("an id the API rejects is not an event", async () => {
  fetchMock.mockResolvedValue(json({ detail: "invalid" }, 422));

  expect(await getEvent("0b27e755-7aa5-530d-8125-2f2964535896")).toBeNull();
});

test("a deployed container without the API address fails clearly", async () => {
  vi.stubEnv("API_INTERNAL_URL", "");
  vi.stubEnv("NODE_ENV", "production");

  await expect(listCategories()).rejects.toThrow("API_INTERNAL_URL is not set");
  expect(fetchMock).not.toHaveBeenCalled();
});
