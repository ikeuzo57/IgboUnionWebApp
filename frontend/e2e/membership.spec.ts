import { expect, test } from "@playwright/test";

test("visitor opens Membership from the header", async ({ page, isMobile }) => {
  test.skip(isMobile, "no phone navigation yet");
  await page.goto("/");

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Membership" }).click();

  await expect(page).toHaveURL(/\/membership$/);
  await expect(page.getByRole("heading", { level: 1, name: "Membership" })).toBeVisible();
  await expect(page).toHaveTitle(/Membership/);
});

test("Membership shows the benefits and one kind of membership, without prices", async ({ page }) => {
  await page.goto("/membership");

  await expect(page.getByRole("heading", { name: "Membership Benefits" })).toBeVisible();
  await expect(page.getByText("Access to exclusive events")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Become a Member" })).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByText(/\$\d/)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Join Now" })).toHaveAttribute("href", "/join");
});

test("the page does not scroll sideways on any screen", async ({ page }) => {
  await page.goto("/membership");

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("Membership looks as approved", async ({ page }) => {
  await page.goto("/membership");
  await expect(page.getByRole("heading", { level: 1, name: "Membership" })).toBeVisible();
  await expect(page).toHaveScreenshot("membership.png", { fullPage: true, timeout: 20_000 });
});
