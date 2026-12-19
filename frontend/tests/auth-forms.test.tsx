import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const signIn = vi.fn();
const setPassword = vi.fn();
vi.mock("@/app/(auth)/login/actions", () => ({ signIn: (...args: unknown[]) => signIn(...args) }));
vi.mock("@/app/(auth)/auth/set-password/actions", () => ({ setPassword: (...args: unknown[]) => setPassword(...args) }));

import { LoginForm } from "@/components/auth/LoginForm";
import { SetPasswordForm } from "@/components/auth/SetPasswordForm";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

test("the sign-in form has labelled fields and the right autofill hints", () => {
  render(<LoginForm next="/account" />);

  expect(input("Email Address").getAttribute("autocomplete")).toBe("username");
  expect(input("Password").type).toBe("password");
  expect(input("Password").getAttribute("autocomplete")).toBe("current-password");
  expect((screen.getByRole("button", { name: "Sign In" }) as HTMLButtonElement).disabled).toBe(false);
});

test("where to go after signing in travels as a hidden field", () => {
  const { container } = render(<LoginForm next="/events" />);

  expect((container.querySelector('input[name="next"]') as HTMLInputElement).value).toBe("/events");
});

test("an error from the server is shown as an alert and keeps the email but not the password", async () => {
  signIn.mockResolvedValue({ error: "That email address and password do not match. Please try again.", email: "ada@example.org" });
  render(<LoginForm next="/account" />);

  fireEvent.change(input("Email Address"), { target: { value: "ada@example.org" } });
  fireEvent.change(input("Password"), { target: { value: "whatever" } });
  fireEvent.submit(screen.getByRole("button", { name: "Sign In" }).closest("form")!);

  expect((await screen.findByRole("alert")).textContent).toContain("do not match");
  await waitFor(() => expect(input("Email Address").value).toBe("ada@example.org"));
  expect(input("Password").value).toBe("");
  expect(input("Password").getAttribute("aria-describedby")).toBe("login-error");
  expect(signIn).toHaveBeenCalledOnce();
  const form = signIn.mock.calls[0][1] as FormData;
  expect(form.get("email")).toBe("ada@example.org");
  expect(form.get("next")).toBe("/account");
});

test("the password form asks twice and explains the length", () => {
  render(<SetPasswordForm />);

  expect(input("New Password").getAttribute("autocomplete")).toBe("new-password");
  expect(input("Confirm Password").type).toBe("password");
  expect(screen.getByText(/at least 12 characters/i)).toBeTruthy();
});

test("a password problem is announced", async () => {
  setPassword.mockResolvedValue({ error: "Use at least 12 characters." });
  render(<SetPasswordForm />);

  fireEvent.change(input("New Password"), { target: { value: "short" } });
  fireEvent.change(input("Confirm Password"), { target: { value: "short" } });
  fireEvent.submit(screen.getByRole("button", { name: "Save Password" }).closest("form")!);

  expect((await screen.findByRole("alert")).textContent).toContain("at least 12 characters");
});
