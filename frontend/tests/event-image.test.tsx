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
