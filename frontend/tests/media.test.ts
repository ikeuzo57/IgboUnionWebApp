import { afterEach, expect, test, vi } from "vitest";

import { mediaUrl } from "@/lib/media";

afterEach(() => vi.unstubAllEnvs());

test("builds an address from the base and the relative key", () => {
  vi.stubEnv("MEDIA_BASE_URL", "https://files.example.org/public-media/");

  expect(mediaUrl("gallery/yam/one.jpg")).toBe("https://files.example.org/public-media/gallery/yam/one.jpg");
});

test("has no address without a base", () => {
  vi.stubEnv("MEDIA_BASE_URL", "");

  expect(mediaUrl("gallery/one.jpg")).toBeNull();
});

test("only http and https bases are used", () => {
  vi.stubEnv("MEDIA_BASE_URL", "javascript:alert(1)//");

  expect(mediaUrl("gallery/one.jpg")).toBeNull();
});

test.each(["/etc/passwd", "../secret.jpg", "a/../b.jpg", "https://evil.example/x.jpg", "Upper.jpg", "", "a b.jpg", "a?b=1.jpg"])(
  "refuses the key %j",
  (key) => {
    vi.stubEnv("MEDIA_BASE_URL", "https://files.example.org");

    expect(mediaUrl(key)).toBeNull();
  },
);
