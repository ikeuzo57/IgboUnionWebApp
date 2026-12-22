import { expect, test, type Page } from "@playwright/test";

// Each run uses its own address, so earlier runs never count against it.
const email = () => `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.org`;

async function fill(page: Page, address = email()) {
  await page.getByLabel("First Name").fill("Ada");
  await page.getByLabel("Last Name").fill("Obi");
  await page.getByLabel("Email Address").fill(address);
  await page.getByLabel("Phone Number").fill("314 555 0142");
  await page.getByLabel("Marital Status").selectOption({ label: "Single" });
  await page.getByLabel("Month").selectOption({ label: "May" });
  await page.getByLabel("Day", { exact: true }).selectOption({ label: "17" });
  await page.getByLabel("How did you hear about the Union?").selectOption({ label: "A friend or member" });
}

test("visitor opens the application from Join Us in the header", async ({ page }) => {
  await page.goto("/");

  await page.getByRole("banner").getByRole("link", { name: "Join Us" }).click();

  await expect(page).toHaveURL(/\/join$/);
  await expect(page.getByRole("heading", { level: 1, name: "Join the Igbo Union" })).toBeVisible();
  await expect(page).toHaveTitle(/Join the Union/);
});

test("visitor opens the application from Join Now on Membership", async ({ page }) => {
  await page.goto("/membership");

  await page.getByRole("link", { name: "Join Now" }).click();

  await expect(page).toHaveURL(/\/join$/);
});

test("an empty form shows what is missing and sends nothing", async ({ page }) => {
  let posted = false;
  await page.route("**/api/v1/new_membership", (route) => {
    posted = true;
    return route.abort();
  });
  await page.goto("/join");

  await page.getByRole("button", { name: "Submit Application" }).click();

  await expect(page.getByText("Enter your first name.")).toBeVisible();
  await expect(page.getByText("Please confirm you have read the privacy notice.")).toBeVisible();
  await expect(page.getByLabel("First Name")).toBeFocused();
  expect(posted).toBe(false);
});

test("an applicant who does not confirm they are 18 is told so and nothing is sent", async ({ page }) => {
  let posted = false;
  await page.route("**/api/v1/new_membership", (route) => {
    posted = true;
    return route.abort();
  });
  await page.goto("/join");
  await fill(page);
  await page.getByLabel("I have read the privacy notice.").check();

  await page.getByRole("button", { name: "Submit Application" }).click();

  await expect(page.getByText("You must be 18 or older to apply. Please confirm.")).toBeVisible();
  expect(posted).toBe(false);
});

test("the day list follows the month and there is no year", async ({ page }) => {
  await page.goto("/join");

  await page.getByLabel("Month").selectOption({ label: "February" });

  await expect(page.getByLabel("Day", { exact: true }).locator("option")).toHaveCount(30);
  await expect(page.getByLabel(/year of birth|birth year/i)).toHaveCount(0);
});

test("an application is sent and the confirmation appears", async ({ page }) => {
  await page.goto("/join");
  await fill(page);
  await page.getByLabel("I confirm I am 18 years of age or older.").check();
  await page.getByLabel("I have read the privacy notice.").check();

  await page.getByRole("button", { name: "Submit Application" }).click();

  await expect(page.getByRole("status")).toContainText("Your application has been received");
  await expect(page.getByRole("button", { name: "Submit Application" })).toHaveCount(0);
  await expect(page).toHaveScreenshot("join-sent.png", { fullPage: true, timeout: 20_000 });
});

test("the note box appears only for 'Somewhere else'", async ({ page }) => {
  await page.goto("/join");
  await expect(page.getByLabel("Tell us more (optional)")).toHaveCount(0);

  await page.getByLabel("How did you hear about the Union?").selectOption({ label: "Somewhere else" });

  await expect(page.getByLabel("Tell us more (optional)")).toBeVisible();
});

test("the trap field is not reachable by keyboard", async ({ page }) => {
  await page.goto("/join");

  await page.getByLabel("I have read the privacy notice.").focus();
  await page.keyboard.press("Tab");

  await expect(page.getByRole("button", { name: "Submit Application" })).toBeFocused();
});

test("when the server is busy or down the applicant is told and keeps their answers", async ({ page }) => {
  await page.route("**/api/v1/new_membership", (route) => route.fulfill({ status: 429, body: "{}" }));
  await page.goto("/join");
  await fill(page);
  await page.getByLabel("I confirm I am 18 years of age or older.").check();
  await page.getByLabel("I have read the privacy notice.").check();

  await page.getByRole("button", { name: "Submit Application" }).click();
  await expect(page.locator("form [role=alert]")).toContainText("lot of applications");

  await page.unroute("**/api/v1/new_membership");
  await page.route("**/api/v1/new_membership", (route) => route.fulfill({ status: 503, body: "{}" }));
  await page.getByRole("button", { name: "Submit Application" }).click();

  await expect(page.locator("form [role=alert]")).toContainText("could not be sent");
  await expect(page.getByLabel("Last Name")).toHaveValue("Obi");
});

test("the page does not scroll sideways on any screen", async ({ page }) => {
  await page.goto("/join");

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("the application form looks as approved", async ({ page }) => {
  await page.goto("/join");
  await expect(page.getByRole("heading", { level: 1, name: "Join the Igbo Union" })).toBeVisible();
  await expect(page).toHaveScreenshot("join.png", { fullPage: true, timeout: 20_000 });
});
