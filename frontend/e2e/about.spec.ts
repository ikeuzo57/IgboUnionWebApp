import { expect, test } from "@playwright/test";

test("visitor opens About Us from the header", async ({ page, isMobile }) => {
  // Header links are hidden below 1024 px until the phone menu is designed (docs/BACKLOG.md).
  test.skip(isMobile, "no phone navigation yet");
  await page.goto("/");

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "About Us" }).click();

  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole("heading", { level: 1, name: "About Us" })).toBeVisible();
  await expect(page).toHaveTitle(/About Us/);
});

test("About Us shows the story, pillars and vision", async ({ page }) => {
  await page.goto("/about");

  await expect(page.getByRole("heading", { name: "Our Story" })).toBeVisible();
  await expect(page.getByText("non-profit, non-political, and non-religious")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cultural Preservation" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Global Connection" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Our Vision" })).toBeVisible();
});

test("the section menu jumps to the vision", async ({ page }) => {
  await page.goto("/about");

  await page.getByRole("navigation", { name: "About sections" }).getByRole("link", { name: "Our Vision" }).click();

  await expect(page).toHaveURL(/#our-vision$/);
  await expect(page.getByRole("heading", { name: "Our Vision" })).toBeInViewport();
});

test("the page does not scroll sideways on any screen", async ({ page }) => {
  await page.goto("/about");

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test.describe("visual baselines", () => {
  test("about", async ({ page }) => {
    await page.goto("/about");
    await expect(page.getByRole("heading", { name: "Our Vision" })).toBeVisible();

    await expect(page).toHaveScreenshot("about.png", { fullPage: true, timeout: 20_000 });
  });
});
