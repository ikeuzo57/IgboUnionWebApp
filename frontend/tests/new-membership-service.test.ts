import { afterEach, expect, test, vi } from "vitest";

import type { NewMembershipInput } from "@/api/types";
import { sendNewMembership } from "@/services/new-membership";

const input: NewMembershipInput = {
  first_name: "Ada",
  last_name: "Obi",
  email: "ada@example.org",
  phone: "314 555 0142",
  marital_status: "single",
  birth_month: 5,
  birth_day: 17,
  confirmed_adult: true,
  heard_about: "member",
  heard_about_note: "",
  privacy_notice_accepted: true,
  hp_check: "",
};

afterEach(() => vi.unstubAllGlobals());

function answer(status: number) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

test("posts JSON to the same-origin applications endpoint", async () => {
  const fetchMock = answer(202);

  expect(await sendNewMembership(input)).toBe("sent");

  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe("/api/v1/new_membership");
  expect(options.method).toBe("POST");
  expect(JSON.parse(options.body)).toEqual(input);
});

test.each([
  [429, "busy"],
  [422, "invalid"],
  [413, "invalid"],
  [500, "failed"],
  [404, "failed"],
] as const)("a %i answer is %s", async (status, result) => {
  answer(status);

  expect(await sendNewMembership(input)).toBe(result);
});

test("a network failure is reported as failed", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));

  expect(await sendNewMembership(input)).toBe("failed");
});
