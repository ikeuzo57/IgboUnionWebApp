import { expect, test } from "vitest";

import { eventsHref, parseEventsQuery } from "@/lib/events-query";

test("defaults when nothing is given", () => {
  expect(parseEventsQuery({})).toEqual({ tab: "upcoming", period: "all", category: null, q: "", page: 1 });
});

test("reads valid filters", () => {
  const query = parseEventsQuery({ tab: "past", period: "this_year", category: "virtual", q: " yam ", page: "3" });

  expect(query).toEqual({ tab: "past", period: "this_year", category: "virtual", q: "yam", page: 3 });
});

test.each([
  [{ tab: "admin" }, "tab"],
  [{ period: "next_decade" }, "period"],
  [{ category: "Not A Code!" }, "category"],
  [{ page: "-4" }, "page"],
  [{ page: "abc" }, "page"],
])("ignores an invalid %j", (raw, key) => {
  expect(parseEventsQuery(raw)[key as keyof ReturnType<typeof parseEventsQuery>]).toBe(
    { tab: "upcoming", period: "all", category: null, page: 1 }[key as "tab"],
  );
});

test("limits search text and page number", () => {
  const query = parseEventsQuery({ q: `a\u0000${"x".repeat(200)}`, page: "999999" });

  expect(query.q).toHaveLength(100);
  expect(query.q).not.toContain("\u0000");
  expect(query.page).toBe(500);
});

test("drops a date filter that cannot match past events", () => {
  expect(parseEventsQuery({ tab: "past", period: "next_3_months" }).period).toBe("all");
  expect(parseEventsQuery({ tab: "upcoming", period: "next_3_months" }).period).toBe("next_3_months");
});

test("uses the first value when a parameter is repeated", () => {
  expect(parseEventsQuery({ tab: ["past", "upcoming"] }).tab).toBe("past");
});

test("builds short links and keeps the other filters when paging", () => {
  expect(eventsHref({})).toBe("/events");
  expect(eventsHref({ tab: "past" })).toBe("/events?tab=past");
  const base = parseEventsQuery({ category: "virtual", q: "a b" });
  expect(eventsHref({ page: 2 }, base)).toBe("/events?category=virtual&q=a+b&page=2");
});
