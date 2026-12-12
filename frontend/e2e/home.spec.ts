import { expect, test } from "@playwright/test";

// Sample data from app/seed.py: three events dated 2098, and placeholder counts.

test("visitor sees the Home page sections", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { level: 1, name: /A Stronger\s+Community\s+Together/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "View Upcoming Events" })).toBeVisible();
  const stats = page.getByRole("region", { name: "The Union in numbers" });
  await expect(stats.getByText("Active Members")).toBeVisible();
  await expect(stats.getByText("300")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Upcoming Events" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Support Our Community" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Partner With Us" })).toBeVisible();
});

test("Home lists the three soonest events and opens one", async ({ page }) => {
  await page.goto("/");

  const cards = page.getByRole("article");
  await expect(cards).toHaveCount(3);
  await expect(cards.first().getByRole("heading", { name: "New Yam Festival" })).toBeVisible();

  await page.getByRole("link", { name: "Learn more: Cultural Symposium" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Cultural Symposium" })).toBeVisible();
});

test("View all events goes to the events page", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("link", { name: "View all events" }).click();

  await expect(page).toHaveURL(/\/events$/);
});

test("sponsor placeholders are labelled as samples", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByText("Sample Business 1")).toBeVisible();
});

test("the page does not scroll sideways on any screen", async ({ page }) => {
  await page.goto("/");

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test.describe("visual baselines", () => {
  test("home", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("article")).toHaveCount(3);

    // The page is long and carries a large photo, so a busy runner can need more than 5 s.
    await expect(page).toHaveScreenshot("home.png", { fullPage: true, timeout: 20_000 });
  });
});
