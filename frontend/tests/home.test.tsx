import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";

import type { EventSummary, PublicStats } from "@/api/types";
import { Hero } from "@/components/home/Hero";
import { StatsStrip } from "@/components/home/StatsStrip";
import { UpcomingEvents } from "@/components/home/UpcomingEvents";

afterEach(cleanup);

const stats: PublicStats = { events_this_year: 12, members: 1300, newsletters: null, programs: 15, sponsors: 0 };

const event: EventSummary = {
  id: "0b27e755-7aa5-530d-8125-2f2964535896",
  title: "New Yam Festival",
  description: "Join us.",
  location: "Forest Park, St. Louis, MO",
  starts_at: "2027-01-10T18:00:00Z",
  ends_at: "2027-01-10T22:00:00Z",
  image_path: "events/yam.jpg",
  categories: [],
};

test("hero has one h1 and the Union's motto", () => {
  render(<Hero />);

  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(screen.getAllByText(/Onye aghala/).length).toBeGreaterThan(0);
  expect(screen.getByRole("link", { name: /View Upcoming Events/ }).getAttribute("href")).toBe("/events");
});

test("stats show recorded counts and leave out counts nobody has recorded", () => {
  render(<StatsStrip stats={stats} />);

  const tiles = within(screen.getByRole("list")).getAllByRole("listitem");
  expect(tiles.map((tile) => tile.textContent)).toEqual([
    "1,300Active Members",
    "12Events This Year",
    "15Community Programs",
    "0Sponsors & Partners",
  ]);
});

test("stats show nothing at all when the API could not be reached", () => {
  render(<StatsStrip stats={null} />);

  expect(screen.queryByRole("list")).toBeNull();
});

test("upcoming events link to their details and hide the stored image path", () => {
  const { container } = render(<UpcomingEvents events={[event]} />);

  expect(screen.getByRole("link", { name: "New Yam Festival" }).getAttribute("href")).toBe(`/events/${event.id}`);
  expect(screen.getByRole("link", { name: "Learn more: New Yam Festival" })).toBeDefined();
  expect(container.innerHTML).not.toContain("yam.jpg");
});

test("no events and an unreachable API each get their own message", () => {
  const { rerender } = render(<UpcomingEvents events={[]} />);
  expect(screen.getByText(/No upcoming events are scheduled yet/)).toBeDefined();

  rerender(<UpcomingEvents events={null} />);
  expect(screen.getByRole("alert").textContent).toContain("couldn't load events");
});
