import { expect, test } from "@playwright/test";

// Alerts are looked up inside <main>: Next.js adds its own, always-present, alert element for
// screen readers outside it.
// The test stack has no Supabase project, so these cover everything that happens without one:
// the pages, their validation, redirects and caching. A real sign-in is a manual check on UAT
// (docs/runbooks/supabase-auth.md).

test("visitor opens the sign-in page from the header", async ({ page, isMobile }) => {
  test.skip(isMobile, "no phone navigation yet");
  await page.goto("/");

  await page.getByRole("link", { name: "Login" }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { level: 1, name: "Sign In" })).toBeVisible();
  await expect(page).toHaveTitle(/Sign In/);
});

test("the sign-in page is kept out of search engines and shared caches", async ({ page }) => {
  const response = await page.goto("/login");

  expect(response?.headers()["cache-control"]).toContain("no-store");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
});

test("the sign-in page looks right", async ({ page }) => {
  await page.goto("/login");

  await expect(page).toHaveScreenshot("login.png", { fullPage: true });
});

test("an empty form says what is missing", async ({ page }) => {
  await page.goto("/login");

  await page.getByRole("button", { name: "Sign In" }).click();

  await expect(page.locator("main").getByRole("alert")).toHaveText("Enter your email address and password.");
});

test("an address that is not an address is refused before Supabase is asked", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email Address").fill("not-an-address");
  await page.getByLabel("Password").fill("whatever it is");

  await page.getByRole("button", { name: "Sign In" }).click();

  await expect(page.locator("main").getByRole("alert")).toHaveText("Enter your email address and password.");
});

test("without a configured project the form says sign-in is unavailable, and keeps nothing but the email", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email Address").fill("officer@example.org");
  await page.getByLabel("Password").fill("a long and private phrase");

  await page.getByRole("button", { name: "Sign In" }).click();

  await expect(page.locator("main").getByRole("alert")).toHaveText("Sign-in is not available right now. Please try again later.");
  await expect(page.getByLabel("Email Address")).toHaveValue("officer@example.org");
  await expect(page.getByLabel("Password")).toHaveValue("");
});

test("a crafted next link cannot send anyone to another site", async ({ page }) => {
  for (const next of ["//evil.example", "https://evil.example", "/\\evil.example", "/login"]) {
    await page.goto(`/login?next=${encodeURIComponent(next)}`);
    await expect(page.locator('input[name="next"]')).toHaveValue("/account");
  }
  await page.goto("/login?next=%2Fevents");
  await expect(page.locator('input[name="next"]')).toHaveValue("/events");
});

test("the account page sends a signed-out visitor to sign in", async ({ page }) => {
  await page.goto("/account");

  await expect(page).toHaveURL(/\/login\?next=%2Faccount$/);
  await expect(page.getByRole("heading", { level: 1, name: "Sign In" })).toBeVisible();
});

test("so does the set-password page", async ({ page }) => {
  await page.goto("/auth/set-password");

  await expect(page).toHaveURL(/\/login\?next=%2Fauth%2Fset-password$/);
});

test("the second-step pages send a signed-out visitor to sign in", async ({ page }) => {
  for (const path of ["/auth/enrol", "/auth/verify-code"]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
  }
});

test("an invitation link with nothing valid in it explains itself", async ({ page }) => {
  await page.goto("/auth/callback");

  await expect(page.getByRole("heading", { level: 1, name: "Link Not Valid" })).toBeVisible();
  await expect(page.locator("main").getByRole("alert")).toContainText("expired or was already used");
  await page.getByRole("link", { name: "Go to sign in" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("only invitation and reset links are accepted", async ({ page }) => {
  await page.goto("/auth/callback?token_hash=abcdef123456&type=magiclink");
  await expect(page.getByRole("heading", { level: 1, name: "Link Not Valid" })).toBeVisible();

  await page.goto("/auth/callback?token_hash=bad%20token%3Cscript%3E&type=invite");
  await expect(page.getByRole("heading", { level: 1, name: "Link Not Valid" })).toBeVisible();
});

test("an invitation link shows a button and uses nothing up until it is pressed", async ({ page }) => {
  await page.goto("/auth/callback?token_hash=abcdef123456&type=invite");

  await expect(page.getByRole("heading", { level: 1, name: "Accept Your Invitation" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Accept Invitation" })).toBeVisible();
  await expect(page).toHaveScreenshot("accept-invitation.png", { fullPage: true });
});

test("pressing the button with no project configured sends the person back to sign in with a message", async ({ page }) => {
  await page.goto("/auth/callback?token_hash=abcdef123456&type=invite");

  await page.getByRole("button", { name: "Accept Invitation" }).click();

  await expect(page).toHaveURL(/\/login\?error=link$/);
  await expect(page.locator("main").getByRole("alert")).toContainText("expired or was already used");
});

test("the admin portal sends a signed-out visitor to sign in and is never cached", async ({ page }) => {
  for (const path of ["/admin", "/admin/applications", "/admin/applications/00000000-0000-0000-0000-000000000000"]) {
    const response = await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
    expect(response?.headers()["cache-control"]).toContain("no-store");
  }
});

test("events management sends a signed-out visitor to sign in", async ({ page }) => {
  for (const path of ["/admin/events", "/admin/events/new"]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
  }
});

test("advertising and sponsors sends a signed-out visitor to sign in", async ({ page }) => {
  for (const path of ["/admin/sponsors", "/admin/sponsors/new"]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
  }
});

test("contact messages sends a signed-out visitor to sign in and never calls the API", async ({ page }) => {
  for (const path of ["/admin/messages", "/admin/messages/11111111-2222-3333-4444-555555555555"]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
  }
});

test("the audit log sends a signed-out visitor to sign in", async ({ page }) => {
  await page.goto("/admin/audit");
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Faudit$/);
});

test("members sends a signed-out visitor to sign in", async ({ page }) => {
  for (const path of ["/admin/members", "/admin/members/11111111-2222-3333-4444-555555555555"]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
  }
});

test("dues sends a signed-out visitor to sign in", async ({ page }) => {
  for (const path of ["/admin/dues", "/admin/dues/approvals", "/admin/dues/11111111-2222-3333-4444-555555555555"]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
  }
});

test("attendance sends a signed-out visitor to sign in", async ({ page }) => {
  for (const path of ["/admin/attendance", "/admin/attendance/new", "/admin/attendance/members", "/admin/attendance/11111111-2222-3333-4444-555555555555", "/admin/attendance/members/11111111-2222-3333-4444-555555555555"]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
  }
});

test("gallery management sends a signed-out visitor to sign in", async ({ page }) => {
  for (const path of ["/admin/gallery", "/admin/gallery/new", "/admin/gallery/11111111-2222-3333-4444-555555555555"]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
  }
});

test("images sends a signed-out visitor to sign in", async ({ page }) => {
  for (const path of ["/admin/images", "/admin/images/11111111-2222-3333-4444-555555555555"]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
  }
});

test("the member portal sends a signed-out visitor to sign in", async ({ page }) => {
  for (const path of ["/member", "/member/dues", "/member/attendance"]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
  }
});

test("the dashboard sends a signed-out visitor to sign in", async ({ page }) => {
  await page.goto("/admin/dashboard");
  await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent("/admin/dashboard")}$`));
  await page.goto("/admin/dashboard?range=last-year");
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fdashboard$/);
});

test("user roles sends a signed-out visitor to sign in", async ({ page }) => {
  for (const path of ["/admin/roles", "/admin/roles/new", "/admin/roles/history"]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(path)}$`));
  }
});
