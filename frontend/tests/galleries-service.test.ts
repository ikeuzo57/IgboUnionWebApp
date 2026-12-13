import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { parseGalleryQuery } from "@/lib/gallery-query";
import { getGallery, listGalleries } from "@/services/galleries";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubEnv("API_INTERNAL_URL", "http://api.test");
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

test("lists albums with the category and the page offset", async () => {
  fetchMock.mockResolvedValue(json({ items: [], total: 0, limit: 12, offset: 12 }));

  await listGalleries(parseGalleryQuery({ category: "youth", page: "2" }));

  const [url] = fetchMock.mock.calls[0];
  expect(url).toBe("http://api.test/api/v1/galleries?limit=12&offset=12&category=youth");
});

test("an unknown album is null", async () => {
  fetchMock.mockResolvedValue(json({ detail: "Gallery not found" }, 404));

  expect(await getGallery("0b27e755-7aa5-530d-8125-2f2964535896")).toBeNull();
});

test("something that is not an id never reaches the API", async () => {
  expect(await getGallery("../../admin")).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});
