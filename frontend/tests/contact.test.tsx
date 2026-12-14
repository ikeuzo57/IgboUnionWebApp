import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import ContactPage from "@/app/contact/page";
import { ContactForm, validate } from "@/components/contact/ContactForm";
import { sendContactMessage } from "@/services/contact";

vi.mock("@/services/contact", () => ({ sendContactMessage: vi.fn() }));
const send = vi.mocked(sendContactMessage);

beforeEach(() => send.mockReset());
afterEach(cleanup);

function fill(values: Partial<Record<"name" | "email" | "subject" | "message", string>>) {
  for (const [name, value] of Object.entries(values)) {
    const label = { name: "Full Name", email: "Email Address", subject: "Subject", message: "Message" }[name]!;
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
}
const all = { name: " Ada Obi ", email: "ada@example.org", subject: "Hello", message: "Hi there" };

test("the page has one h1 and the form, and no details until the owner supplies them", () => {
  render(<ContactPage />);

  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Send Message" })).toBeDefined();
  expect(screen.queryByRole("heading", { name: "Get In Touch" })).toBeNull();
  expect(screen.queryByText(/@igbounion|\(314\)/)).toBeNull();
});

test("validate names each missing or malformed field", () => {
  expect(validate({ name: " ", email: "x", subject: "", message: "", hp_check: "" })).toEqual({
    name: "Enter your name.",
    email: "Enter a valid email address.",
    subject: "Enter a subject.",
    message: "Enter your message.",
  });
  expect(validate({ ...all, hp_check: "" })).toEqual({});
});

test("an incomplete form shows errors, marks the field and sends nothing", () => {
  render(<ContactForm />);

  fireEvent.click(screen.getByRole("button", { name: "Send Message" }));

  expect(screen.getByText("Enter your name.")).toBeDefined();
  const name = screen.getByLabelText("Full Name");
  expect(name.getAttribute("aria-invalid")).toBe("true");
  expect(name.getAttribute("aria-describedby")).toBe("contact-name-error");
  expect(document.activeElement).toBe(name);
  expect(send).not.toHaveBeenCalled();
});

test("a valid form sends trimmed values and shows the thank-you message", async () => {
  send.mockResolvedValue("sent");
  render(<ContactForm />);
  fill(all);

  fireEvent.click(screen.getByRole("button", { name: "Send Message" }));

  await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Thank you"));
  expect(send).toHaveBeenCalledWith({ name: "Ada Obi", email: "ada@example.org", subject: "Hello", message: "Hi there", hp_check: "" });
  expect(screen.queryByRole("button", { name: "Send Message" })).toBeNull();
});

test.each([
  ["busy", /lot of messages/],
  ["invalid", /could not accept/],
  ["failed", /could not be sent/],
] as const)("a %s answer shows a message and keeps what was typed", async (result, message) => {
  send.mockResolvedValue(result);
  render(<ContactForm />);
  fill(all);

  fireEvent.click(screen.getByRole("button", { name: "Send Message" }));

  await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(message));
  expect((screen.getByLabelText("Subject") as HTMLInputElement).value).toBe("Hello");
});

test("the button is disabled while sending, so a message cannot be sent twice", async () => {
  let finish!: (value: "sent") => void;
  send.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  render(<ContactForm />);
  fill(all);

  const button = screen.getByRole("button", { name: "Send Message" });
  fireEvent.click(button);
  await waitFor(() => expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true));
  fireEvent.submit(button.closest("form")!);

  expect(send).toHaveBeenCalledTimes(1);
  finish("sent");
});

test("the trap field is hidden from people and assistive technology", () => {
  const { container } = render(<ContactForm />);

  const trap = container.querySelector("input[name=hp_check]") as HTMLInputElement;
  expect(trap.tabIndex).toBe(-1);
  expect(trap.closest("[aria-hidden=true]")).not.toBeNull();
  expect(trap.autocomplete).toBe("off");
});

test("a filled trap field is passed on to the server, which drops the message", async () => {
  send.mockResolvedValue("sent");
  const { container } = render(<ContactForm />);
  fill(all);
  fireEvent.change(container.querySelector("input[name=hp_check]")!, { target: { value: "spam" } });

  fireEvent.click(screen.getByRole("button", { name: "Send Message" }));

  await waitFor(() => expect(send).toHaveBeenCalled());
  expect(send.mock.calls[0][0].hp_check).toBe("spam");
});

test("fields carry the API's length limits", () => {
  render(<ContactForm />);

  expect(screen.getByLabelText("Full Name").getAttribute("maxlength")).toBe("100");
  expect(screen.getByLabelText("Message").getAttribute("maxlength")).toBe("5000");
});
