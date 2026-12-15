import { afterEach, expect, test, vi } from "vitest";

import { sendContactMessage } from "@/services/contact";

const input = { name: "Ada", email: "ada@example.org", subject: "Hi", message: "Hello", hp_check: "" };

afterEach(() => vi.unstubAllGlobals());

function answer(status: number) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

test("posts JSON to the same-origin contact endpoint", async () => {
  const fetchMock = answer(202);

  expect(await sendContactMessage(input)).toBe("sent");

  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe("/api/v1/contact");
  expect(options.method).toBe("POST");
  expect(JSON.parse(options.body)).toEqual(input);
});

test.each([
  [429, "busy"],
  [422, "invalid"],
  [413, "invalid"],
  [500, "failed"],
  [503, "failed"],
] as const)("status %i means %s", async (status, expected) => {
  answer(status);

  expect(await sendContactMessage(input)).toBe(expected);
});

test("a network error means failed", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));

  expect(await sendContactMessage(input)).toBe("failed");
});
