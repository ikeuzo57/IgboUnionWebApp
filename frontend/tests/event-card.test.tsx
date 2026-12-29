import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";

import type { EventSummary } from "@/api/types";
import { EventCard } from "@/components/events/EventCard";

afterEach(cleanup);

const event: EventSummary = {
  id: "0b27e755-7aa5-530d-8125-2f2964535896",
  title: "New Yam Festival",
  description: "Join us for our annual celebration.",
  location: "Forest Park, St. Louis, MO",
  starts_at: "2027-01-10T18:00:00Z",
  ends_at: "2027-01-10T22:00:00Z",
  image_path: "events/yam.jpg",
  image: null,
  categories: [
    { code: "cultural", name: "Cultural Events" },
    { code: "social-family", name: "Social & Family" },
  ],
};

test("shows the public details and links to the event", () => {
  render(<ul><EventCard event={event} /></ul>);

  expect(screen.getByRole("heading", { name: "New Yam Festival" })).toBeDefined();
  expect(screen.getByText("Sun, Jan 10, 2027 • 12:00 PM")).toBeDefined();
  expect(screen.getByText("Forest Park, St. Louis, MO")).toBeDefined();
  expect(screen.getByText("Cultural Events")).toBeDefined();
  const link = screen.getByRole("link", { name: "View details: New Yam Festival" });
  expect(link.getAttribute("href")).toBe(`/events/${event.id}`);
});

test("does not render the stored image path", () => {
  const { container } = render(<ul><EventCard event={event} /></ul>);

  expect(container.querySelector("img")).toBeNull();
  expect(container.innerHTML).not.toContain("yam.jpg");
});
