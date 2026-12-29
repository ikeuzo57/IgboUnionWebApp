import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import { EventImage } from "@/components/events/EventImage";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

test("a stored picture is shown from the public storage address, described by the title", () => {
  vi.stubEnv("MEDIA_BASE_URL", "https://project.supabase.co/storage/v1/object/public");

  render(<EventImage path="event-images/abc.jpg" title="New Yam Festival" />);

  expect(screen.getByRole("img", { name: "New Yam Festival" }).getAttribute("src")).toBe(
    "https://project.supabase.co/storage/v1/object/public/event-images/abc.jpg",
  );
});

test.each([
  [null, "https://media.example"],
  ["event-images/abc.jpg", ""],
  ["../secret", "https://media.example"],
  ["https://evil.example/x.jpg", "https://media.example"],
])("path %s with base %s shows the placeholder", (path, base) => {
  vi.stubEnv("MEDIA_BASE_URL", base);

  render(<EventImage path={path} title="New Yam Festival" />);

  expect(screen.queryByRole("img")).toBeNull();
});

const picture = (overrides = {}) => ({
  alt_text: "Children in costume",
  decorative: false,
  width: 1280,
  height: 960,
  focal_x: 0.25,
  focal_y: 0.75,
  sizes: [
    { path: "media-public/b.webp", width: 640, height: 480 },
    { path: "media-public/a.webp", width: 320, height: 240 },
  ],
  ...overrides,
});

test("a library picture offers every size, so the browser takes the one that suits the frame", () => {
  vi.stubEnv("MEDIA_BASE_URL", "https://media.example");

  render(<EventImage picture={picture()} path="event-images/old.jpg" title="New Yam Festival" />);

  const image = screen.getByRole("img", { name: "Children in costume" });
  expect(image.getAttribute("srcset")).toBe("https://media.example/media-public/a.webp 320w, https://media.example/media-public/b.webp 640w");
  expect(image.getAttribute("sizes")).toMatch(/208px/);
  // It takes over from the older single file, and the frame trims around the focal point.
  expect(image.getAttribute("src")).not.toContain("old.jpg");
  expect(image.style.objectPosition).toBe("25% 75%");
});

test("a library picture without a description falls back to the title, and a decorative one is silent", () => {
  vi.stubEnv("MEDIA_BASE_URL", "https://media.example");
  const { rerender } = render(<EventImage picture={picture({ alt_text: null })} path={null} title="New Yam Festival" />);
  expect(screen.getByRole("img", { name: "New Yam Festival" })).toBeTruthy();

  rerender(<EventImage picture={picture({ alt_text: null, decorative: true })} path={null} title="New Yam Festival" />);
  expect(screen.queryByRole("img", { name: "New Yam Festival" })).toBeNull();
});

test("a library picture with no usable address shows the older picture, or the placeholder", () => {
  vi.stubEnv("MEDIA_BASE_URL", "https://media.example");
  const bad = picture({ sizes: [{ path: "../secret", width: 320, height: 240 }] });

  const { rerender } = render(<EventImage picture={bad} path="event-images/old.jpg" title="T" />);
  expect(screen.getByRole("img").getAttribute("src")).toBe("https://media.example/event-images/old.jpg");

  rerender(<EventImage picture={bad} path={null} title="T" />);
  expect(screen.queryByRole("img")).toBeNull();
});
