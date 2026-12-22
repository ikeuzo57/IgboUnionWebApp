import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import JoinPage from "@/app/join/page";
import { NewMembershipForm, validate } from "@/components/join/NewMembershipForm";
import { sendNewMembership } from "@/services/new-membership";

vi.mock("@/services/new-membership", () => ({ sendNewMembership: vi.fn() }));
const send = vi.mocked(sendNewMembership);

beforeEach(() => send.mockReset());
afterEach(cleanup);

const LABELS = {
  first_name: "First Name",
  last_name: "Last Name",
  email: "Email Address",
  phone: "Phone Number",
  marital_status: "Marital Status",
  birth_month: "Month",
  birth_day: "Day",
  heard_about: "How did you hear about the Union?",
} as const;

function fill(values: Partial<Record<keyof typeof LABELS, string>>) {
  for (const [name, value] of Object.entries(values)) {
    fireEvent.change(screen.getByLabelText(LABELS[name as keyof typeof LABELS]), { target: { value } });
  }
}
const all = { first_name: " Ada ", last_name: "Obi", email: "ada@example.org", phone: "314 555 0142", marital_status: "single", birth_month: "5", birth_day: "17", heard_about: "member" };
const accept = () => {
  fireEvent.click(screen.getByLabelText("I confirm I am 18 years of age or older."));
  fireEvent.click(screen.getByLabelText("I have read the privacy notice."));
};
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Submit Application" }));

const blank = { first_name: "", last_name: "", email: "", phone: "", marital_status: "" as const, birth_month: 0, birth_day: 0, confirmed_adult: false, heard_about: "" as const, heard_about_note: "", privacy_notice_accepted: false, hp_check: "" };

test("the page has one h1, the age note, the form and the privacy notice", () => {
  render(<JoinPage />);

  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(screen.getByText("Open to individuals 18 years and above.")).toBeDefined();
  expect(screen.getByRole("heading", { name: "How we use your information" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Submit Application" })).toBeDefined();
});

test("the form asks for no address, payment or password", () => {
  const { container } = render(<NewMembershipForm />);

  const names = [...container.querySelectorAll("input, select, textarea")].map((el) => el.getAttribute("name"));
  expect(names).toEqual(["first_name", "last_name", "email", "phone", "marital_status", "birth_month", "birth_day", "heard_about", "confirmed_adult", "privacy_notice_accepted", "hp_check"]);
  expect(container.querySelector("input[type=password]")).toBeNull();
});

test("validate names each missing field", () => {
  expect(validate(blank)).toEqual({
    first_name: "Enter your first name.",
    last_name: "Enter your last name.",
    email: "Enter your email address.",
    phone: "Enter your phone number.",
    marital_status: "Choose single or married.",
    birth_month: "Choose the month of your birthday.",
    birth_day: "Choose the day of your birthday.",
    confirmed_adult: "You must be 18 or older to apply. Please confirm.",
    heard_about: "Choose how you heard about the Union.",
    privacy_notice_accepted: "Please confirm you have read the privacy notice.",
  });
});

test("validate rejects malformed emails and phones", () => {
  const bad = { ...blank, first_name: "A", last_name: "B", marital_status: "single" as const, birth_month: 5, birth_day: 17, confirmed_adult: true, heard_about: "member" as const, privacy_notice_accepted: true };

  expect(validate({ ...bad, email: "x", phone: "12" })).toEqual({
    email: "Enter a valid email address.",
    phone: "Enter a valid phone number.",
  });
  expect(validate({ ...bad, email: "a@b.co", phone: "abc-defg-hij" })).toEqual({ phone: "Enter a valid phone number." });
});

test("a day the month does not have is refused, and 29 February is allowed", () => {
  const ok = { ...blank, first_name: "A", last_name: "B", email: "a@b.co", phone: "3145550142", marital_status: "married" as const, confirmed_adult: true, heard_about: "member" as const, privacy_notice_accepted: true };

  expect(validate({ ...ok, birth_month: 2, birth_day: 29 })).toEqual({});
  expect(validate({ ...ok, birth_month: 2, birth_day: 30 }).birth_day).toBe("February does not have that many days.");
  expect(validate({ ...ok, birth_month: 4, birth_day: 31 }).birth_day).toBe("April does not have that many days.");
  expect(validate({ ...ok, birth_month: 12, birth_day: 31 })).toEqual({});
});

test("nobody under 18 can apply: the confirmation is required", () => {
  const ok = { ...blank, first_name: "A", last_name: "B", email: "a@b.co", phone: "3145550142", marital_status: "single" as const, birth_month: 1, birth_day: 1, heard_about: "member" as const, privacy_notice_accepted: true };

  expect(validate({ ...ok, confirmed_adult: false }).confirmed_adult).toBe("You must be 18 or older to apply. Please confirm.");
  expect(validate({ ...ok, confirmed_adult: true })).toEqual({});
});

test("an incomplete form shows errors, marks the first field and sends nothing", () => {
  render(<NewMembershipForm />);

  submit();

  expect(screen.getByText("Enter your first name.")).toBeDefined();
  const first = screen.getByLabelText("First Name");
  expect(first.getAttribute("aria-invalid")).toBe("true");
  expect(first.getAttribute("aria-describedby")).toBe("apply-first_name-error");
  expect(document.activeElement).toBe(first);
  expect(send).not.toHaveBeenCalled();
});

test("the privacy checkbox is required", () => {
  render(<NewMembershipForm />);
  fill(all);

  submit();

  expect(screen.getByText("Please confirm you have read the privacy notice.")).toBeDefined();
  expect(send).not.toHaveBeenCalled();
});

test("the birthday has months by name, days that follow the month, and no year", () => {
  const { container } = render(<NewMembershipForm />);
  const month = screen.getByLabelText("Month") as HTMLSelectElement;
  // Choosing a month replaces the day list, so look it up each time.
  const count = () => [...(screen.getByLabelText("Day") as HTMLSelectElement).options].filter((option) => option.value).length;

  expect([...month.options].map((option) => option.text).slice(1, 3)).toEqual(["January", "February"]);
  expect(count()).toBe(31);
  fireEvent.change(month, { target: { value: "2" } });
  expect(count()).toBe(29);
  fireEvent.change(month, { target: { value: "4" } });
  expect(count()).toBe(30);
  expect(container.querySelector("input[type=date]")).toBeNull();
  expect(screen.queryByLabelText(/year of birth|birth year/i)).toBeNull();
});

test("marital status offers only single and married", () => {
  render(<NewMembershipForm />);

  const options = [...(screen.getByLabelText("Marital Status") as HTMLSelectElement).options].map((option) => option.text);
  expect(options).toEqual(["Select one", "Single", "Married"]);
});

test("a valid form sends trimmed values and shows the confirmation", async () => {
  send.mockResolvedValue("sent");
  render(<NewMembershipForm />);
  fill(all);
  accept();

  submit();

  await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Thank you"));
  expect(send).toHaveBeenCalledWith({
    first_name: "Ada",
    last_name: "Obi",
    email: "ada@example.org",
    phone: "314 555 0142",
    marital_status: "single",
    birth_month: 5,
    birth_day: 17,
    confirmed_adult: true,
    heard_about: "member",
    heard_about_note: "",
    privacy_notice_accepted: true,
    hp_check: "",
  });
  expect(screen.queryByRole("button", { name: "Submit Application" })).toBeNull();
});

test("the note box appears only for 'Somewhere else' and is sent only then", async () => {
  send.mockResolvedValue("sent");
  render(<NewMembershipForm />);
  expect(screen.queryByLabelText("Tell us more (optional)")).toBeNull();
  fill({ ...all, heard_about: "other" });
  fireEvent.change(screen.getByLabelText("Tell us more (optional)"), { target: { value: " a neighbour " } });
  accept();

  submit();

  await waitFor(() => expect(send).toHaveBeenCalled());
  expect(send.mock.calls[0][0]).toMatchObject({ heard_about: "other", heard_about_note: "a neighbour" });
});

test("the note is dropped when the answer changes away from 'Somewhere else'", async () => {
  send.mockResolvedValue("sent");
  render(<NewMembershipForm />);
  fill({ ...all, heard_about: "other" });
  fireEvent.change(screen.getByLabelText("Tell us more (optional)"), { target: { value: "left behind" } });
  fill({ heard_about: "event" });
  accept();

  submit();

  await waitFor(() => expect(send).toHaveBeenCalled());
  expect(send.mock.calls[0][0]).toMatchObject({ heard_about: "event", heard_about_note: "" });
});

test.each([
  ["busy", /lot of applications/],
  ["invalid", /could not accept/],
  ["failed", /could not be sent/],
] as const)("a %s answer shows a message and keeps what was typed", async (result, message) => {
  send.mockResolvedValue(result);
  render(<NewMembershipForm />);
  fill(all);
  accept();

  submit();

  await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(message));
  expect((screen.getByLabelText("Last Name") as HTMLInputElement).value).toBe("Obi");
});

test("the hidden trap field is out of reach and unlabelled for people", () => {
  const { container } = render(<NewMembershipForm />);

  const trap = container.querySelector("input[name=hp_check]") as HTMLInputElement;
  expect(trap.tabIndex).toBe(-1);
  expect(trap.closest("[aria-hidden=true]")).not.toBeNull();
});
