import { expect, test } from "@playwright/test";

// Sample albums from app/seed.py. No media address is configured, so photos are placeholder tiles.

test("visitor sees the gallery with its category tabs and albums", async ({ page }) => {
  await page.goto("/gallery");

  await expect(page.getByRole("heading", { level: 1, name: "Gallery" })).toBeVisible();
  const tabs = page.getByRole("navigation", { name: "Gallery categories" });
  await expect(tabs.getByRole("link")).toHaveText(["All", "Events", "Cultural Activities", "Community Service", "Youth Programs", "Meetings"]);
  await expect(tabs.getByRole("link", { name: "All" })).toHaveAttribute("aria-current", "page");
  const albums = page.getByRole("list", { name: "Photo albums" }).getByRole("listitem");
  await expect(albums).toHaveCount(5);
  await expect(albums.first().getByRole("link")).toHaveAccessibleName("New Yam Festival 2026, 6 photos");
});

test("visitor filters albums by category", async ({ page }) => {
  await page.goto("/gallery");

  await page.getByRole("link", { name: "Youth Programs" }).click();

  await expect(page).toHaveURL(/category=youth/);
  const albums = page.getByRole("list", { name: "Photo albums" }).getByRole("listitem");
  await expect(albums).toHaveCount(1);
  await expect(albums.first()).toContainText("Youth Excellence Awards");
  await expect(page.getByRole("link", { name: "Youth Programs" })).toHaveAttribute("aria-current", "page");
});

test("visitor opens an album and views its photos with the keyboard", async ({ page }) => {
  await page.goto("/gallery");
  await page.getByRole("link", { name: "New Yam Festival 2026, 6 photos" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "New Yam Festival 2026" })).toBeVisible();
  await expect(page).toHaveTitle(/New Yam Festival 2026/);
  const photos = page.getByRole("button", { name: /^Open photo/ });
  await expect(photos).toHaveCount(6);

  await photos.first().click();
  const viewer = page.getByRole("dialog", { name: "Photo viewer" });
  await expect(viewer).toBeVisible();
  await expect(viewer).toContainText("1 / 6");
  await expect(viewer).toContainText("Sample caption 1");

  await page.keyboard.press("ArrowRight");
  await expect(viewer).toContainText("2 / 6");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(viewer).toContainText("6 / 6");

  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  await expect(photos.first()).toBeFocused();
});

test("an album with no photos says so", async ({ page }) => {
  await page.goto("/gallery?category=meetings");

  await page.getByRole("link", { name: "General Meeting, 0 photos" }).click();

  await expect(page.getByText("There are no photos in this album yet.")).toBeVisible();
});

test("an unknown album is a 404 page, not an error", async ({ page }) => {
  const response = await page.goto("/gallery/00000000-0000-0000-0000-000000000000");

  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "We couldn't find that album" })).toBeVisible();
});

test("nonsense in the address bar falls back to defaults", async ({ page }) => {
  await page.goto("/gallery?category=<script>&page=-9");

  await expect(page.getByRole("list", { name: "Photo albums" }).getByRole("listitem")).toHaveCount(5);
});

test("the pages do not scroll sideways on any screen", async ({ page }) => {
  for (const path of ["/gallery", "/gallery?category=events"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test.describe("visual baselines", () => {
  test("gallery list", async ({ page }) => {
    await page.goto("/gallery");
    await expect(page.getByRole("list", { name: "Photo albums" }).getByRole("listitem")).toHaveCount(5);

    await expect(page).toHaveScreenshot("gallery-list.png", { fullPage: true, timeout: 20_000 });
  });

  test("album with the viewer open", async ({ page }) => {
    await page.goto("/gallery");
    await page.getByRole("link", { name: "New Yam Festival 2026, 6 photos" }).click();
    await expect(page.getByRole("button", { name: /^Open photo/ })).toHaveCount(6);

    await expect(page).toHaveScreenshot("gallery-album.png", { fullPage: true, timeout: 20_000 });

    await page.getByRole("button", { name: /^Open photo 1 of 6/ }).click();
    await expect(page.getByRole("dialog", { name: "Photo viewer" })).toBeVisible();
    await expect(page).toHaveScreenshot("gallery-viewer.png", { timeout: 20_000 });
  });
});
