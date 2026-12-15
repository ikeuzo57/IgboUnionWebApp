import { expect, test, type Page } from "@playwright/test";

// The throttle allows three messages per email address an hour, so every run uses its own.
const email = () => `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.org`;

async function fill(page: Page, address = email()) {
  await page.getByLabel("Full Name").fill("Ada Obi");
  await page.getByLabel("Email Address").fill(address);
  await page.getByLabel("Subject").fill("Hello from the test");
  await page.getByLabel("Message", { exact: true }).fill("This is a test message.");
}

test("visitor opens Contact from the header", async ({ page, isMobile }) => {
  test.skip(isMobile, "no phone navigation yet");
  await page.goto("/");

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Contact" }).click();

  await expect(page).toHaveURL(/\/contact$/);
  await expect(page.getByRole("heading", { level: 1, name: "Contact Us" })).toBeVisible();
  await expect(page).toHaveTitle(/Contact Us/);
});

test("an empty form shows what is missing and sends nothing", async ({ page }) => {
  let posted = false;
  await page.route("**/api/v1/contact", (route) => {
    posted = true;
    return route.abort();
  });
  await page.goto("/contact");

  await page.getByRole("button", { name: "Send Message" }).click();

  await expect(page.getByText("Enter your name.")).toBeVisible();
  await expect(page.getByText("Enter your message.")).toBeVisible();
  await expect(page.getByLabel("Full Name")).toBeFocused();
  expect(posted).toBe(false);
});

test("a message is sent and the thank-you message appears", async ({ page }) => {
  await page.goto("/contact");
  await fill(page);

  await page.getByRole("button", { name: "Send Message" }).click();

  await expect(page.getByRole("status")).toContainText("Thank you. Your message has been sent.");
  await expect(page.getByRole("button", { name: "Send Message" })).toHaveCount(0);
  await expect(page).toHaveScreenshot("contact-sent.png", { fullPage: true, timeout: 20_000 });
});

test("the trap field is not reachable by keyboard", async ({ page }) => {
  await page.goto("/contact");

  await page.getByLabel("Message", { exact: true }).focus();
  await page.keyboard.press("Tab");

  await expect(page.getByRole("button", { name: "Send Message" })).toBeFocused();
});

test("when the server is busy or down the visitor is told and keeps their text", async ({ page }) => {
  await page.route("**/api/v1/contact", (route) => route.fulfill({ status: 429, body: "{}" }));
  await page.goto("/contact");
  await fill(page);

  await page.getByRole("button", { name: "Send Message" }).click();
  await expect(page.locator("form [role=alert]")).toContainText("lot of messages");

  await page.unroute("**/api/v1/contact");
  await page.route("**/api/v1/contact", (route) => route.fulfill({ status: 503, body: "{}" }));
  await page.getByRole("button", { name: "Send Message" }).click();

  await expect(page.locator("form [role=alert]")).toContainText("could not be sent");
  await expect(page.getByLabel("Subject")).toHaveValue("Hello from the test");
});

test("the page does not scroll sideways on any screen", async ({ page }) => {
  await page.goto("/contact");

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("Contact looks as approved", async ({ page }) => {
  await page.goto("/contact");
  await expect(page.getByRole("heading", { level: 1, name: "Contact Us" })).toBeVisible();
  await expect(page).toHaveScreenshot("contact.png", { fullPage: true, timeout: 20_000 });
});
