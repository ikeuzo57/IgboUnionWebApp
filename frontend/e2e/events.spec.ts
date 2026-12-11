import { expect, test } from "@playwright/test";

// Sample events dated 30, 60 and 90 days after 2098-01-01 (see app/seed.py).
const TITLES = ["New Yam Festival", "Cultural Symposium", "Igbo Youth Excellence Awards"];

test("visitor sees upcoming events, soonest first", async ({ page }) => {
  await page.goto("/events");

  await expect(page.getByRole("heading", { level: 1, name: "Programs & Events" })).toBeVisible();
  const cards = page.getByRole("article");
  await expect(cards).toHaveCount(3);
  for (const [index, title] of TITLES.entries()) {
    await expect(cards.nth(index).getByRole("heading", { name: title })).toBeVisible();
  }
  await expect(cards.first()).toContainText("Fri, Jan 31, 2098");
  await expect(cards.first()).toContainText("Forest Park, St. Louis, MO");
});

test("visitor searches and clears the search", async ({ page }) => {
  await page.goto("/events");

  await page.getByLabel("Search events").fill("symposium");
  await page.getByLabel("Search events").press("Enter");

  await expect(page).toHaveURL(/q=symposium/);
  await expect(page.getByRole("article")).toHaveCount(1);

  await page.getByLabel("Search events").fill("no such event");
  await page.getByLabel("Search events").press("Enter");
  await expect(page.getByRole("heading", { name: "No events match your search" })).toBeVisible();
  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page.getByRole("article")).toHaveCount(3);
});

test("visitor filters by category", async ({ page }) => {
  await page.goto("/events");

  await page.getByLabel("Category").selectOption({ label: "Youth & Leadership" });

  await expect(page).toHaveURL(/category=youth-leadership/);
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Igbo Youth Excellence Awards" })).toBeVisible();
});

test("visitor filters by date", async ({ page }) => {
  await page.goto("/events");

  // The sample events are decades away, so nothing starts in the next three months.
  await page.getByLabel("Date").selectOption({ label: "Next 3 Months" });

  await expect(page).toHaveURL(/period=next_3_months/);
  await expect(page.getByRole("heading", { name: "No events match your search" })).toBeVisible();
});

test("visitor opens an event from the list", async ({ page }) => {
  await page.goto("/events");

  await page.getByRole("link", { name: "View details: Cultural Symposium" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Cultural Symposium" })).toBeVisible();
  await expect(page.getByText("St. Louis Community Center")).toBeVisible();
  await expect(page).toHaveTitle(/Cultural Symposium/);
  await page.getByRole("link", { name: /All events/ }).click();
  await expect(page).toHaveURL(/\/events$/);
});

test("past events tab shows its empty state", async ({ page }) => {
  await page.goto("/events");

  await page.getByRole("link", { name: "Past Events" }).click();

  await expect(page).toHaveURL(/tab=past/);
  await expect(page.getByRole("heading", { name: "No past events yet" })).toBeVisible();
});

test("categories tab lists every category", async ({ page }) => {
  await page.goto("/events?tab=categories");

  const categories = page.getByRole("list", { name: "All event categories" });
  await expect(categories.getByRole("listitem")).toHaveCount(7);
  await expect(categories.getByRole("link", { name: "Virtual Events" })).toBeVisible();
});

test("an unknown event is a 404 page, not an error", async ({ page }) => {
  const response = await page.goto("/events/00000000-0000-0000-0000-000000000000");

  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "We couldn't find that event" })).toBeVisible();
});

test("nonsense in the address bar falls back to defaults", async ({ page }) => {
  await page.goto("/events?tab=<script>&period=never&category=%00&page=-9&q=%00");

  await expect(page.getByRole("article")).toHaveCount(3);
});

test("search text is shown as text, never run as markup", async ({ page }) => {
  const attack = "<script>window.attacked = true</script>";
  await page.goto(`/events?q=${encodeURIComponent(attack)}`);

  await expect(page.getByLabel("Search events")).toHaveValue(attack);
  await expect(page.getByRole("heading", { name: "No events match your search" })).toBeVisible();
  expect(await page.evaluate(() => "attacked" in window)).toBe(false);
});

test.describe("visual baselines", () => {
  test("events list", async ({ page }) => {
    await page.goto("/events");
    await expect(page.getByRole("article")).toHaveCount(3);

    await expect(page).toHaveScreenshot("events-list.png", { fullPage: true });
  });

  test("event details", async ({ page }) => {
    await page.goto("/events");
    await page.getByRole("link", { name: "View details: New Yam Festival" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await expect(page).toHaveScreenshot("event-details.png", { fullPage: true });
  });

  test("no matching events", async ({ page }) => {
    await page.goto("/events?q=zzzz");

    await expect(page).toHaveScreenshot("events-empty.png", { fullPage: true });
  });
});
