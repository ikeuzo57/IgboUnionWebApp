import { expect, test } from "vitest";

import { DEFAULT_AFTER_SIGN_IN, safeNext } from "@/lib/safe-next";

test.each([
  ["/account", "/account"],
  ["/events", "/events"],
  ["/events?category=social&page=2", "/events?category=social&page=2"],
  ["/gallery/123", "/gallery/123"],
  // A password reset passes through the code page on its way here.
  ["/auth/set-password", "/auth/set-password"],
])("a path on this site is kept: %s", (value, expected) => {
  expect(safeNext(value)).toBe(expected);
});

test.each([
  ["//evil.example"],
  ["//evil.example/account"],
  ["/\\evil.example"],
  ["/\\/evil.example"],
  ["https://evil.example"],
  ["http://evil.example/account"],
  ["javascript:alert(1)"],
  ["evil.example"],
  ["account"],
  [""],
  ["/%0d%0aSet-Cookie:x=1"],
  ["/account\r\nSet-Cookie: x=1"],
  ["/\u0000"],
  ["/login"],
  ["/login?next=/account"],
  ["/auth/callback"],
  ["/auth/enrol"],
  ["/auth/set-password/extra"],
  ["/" + "a".repeat(250)],
  ["/%2f%2fevil.example"],
  ["/%5cevil.example"],
  ["/%00"],
  ["/%E0%A4%A"],
])("anything that could leave the site or loop back is replaced: %j", (value) => {
  expect(safeNext(value)).toBe(DEFAULT_AFTER_SIGN_IN);
});

test("a missing value falls back to the account page", () => {
  expect(safeNext(null)).toBe("/account");
  expect(safeNext(undefined)).toBe("/account");
});
