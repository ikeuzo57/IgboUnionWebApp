import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import JoinPage from "@/app/join/page";
import { NewMembershipForm, isoDate, latestBirthDate, validate } from "@/components/join/NewMembershipForm";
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
  date_of_birth: "Date of Birth",
  heard_about: "How did you hear about the Union?",
} as const;

function fill(values: Partial<Record<keyof typeof LABELS, string>>) {
  for (const [name, value] of Object.entries(values)) {
    fireEvent.change(screen.getByLabelText(LABELS[name as keyof typeof LABELS]), { target: { value } });
  }
}
const all = { first_name: " Ada ", last_name: "Obi", email: "ada@example.org", phone: "314 555 0142", date_of_birth: "1990-05-17", heard_about: "member" };
const accept = () => fireEvent.click(screen.getByLabelText("I have read the privacy notice."));
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Submit Application" }));

const blank = { first_name: "", last_name: "", email: "", phone: "", date_of_birth: "", heard_about: "" as const, heard_about_note: "", privacy_notice_accepted: false, hp_check: "" };
const TODAY = new Date(2026, 11, 14); // 14 December 2026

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
  expect(names).toEqual(["first_name", "last_name", "email", "phone", "date_of_birth", "heard_about", "privacy_notice_accepted", "hp_check"]);
  expect(container.querySelector("input[type=password]")).toBeNull();
});

test("validate names each missing field", () => {
  expect(validate(blank, TODAY)).toEqual({
    first_name: "Enter your first name.",
    last_name: "Enter your last name.",
    email: "Enter your email address.",
    phone: "Enter your phone number.",
    date_of_birth: "Enter your date of birth.",
    heard_about: "Choose how you heard about the Union.",
    privacy_notice_accepted: "Please confirm you have read the privacy notice.",
  });
});

test("validate rejects malformed emails, phones and dates", () => {
  const bad = { ...blank, first_name: "A", last_name: "B", heard_about: "member" as const, privacy_notice_accepted: true };

  expect(validate({ ...bad, email: "x", phone: "12", date_of_birth: "2020-13-45" }, TODAY)).toEqual({
    email: "Enter a valid email address.",
    phone: "Enter a valid phone number.",
    date_of_birth: "Enter a valid date of birth.",
  });
  expect(validate({ ...bad, email: "a@b.co", phone: "abc-defg-hij", date_of_birth: "1899-12-31" }, TODAY)).toEqual({
    phone: "Enter a valid phone number.",
    date_of_birth: "Enter a valid date of birth.",
  });
  expect(validate({ ...bad, email: "a@b.co", phone: "3145550142", date_of_birth: "2027-01-01" }, TODAY).date_of_birth).toBe("Enter a valid date of birth.");
});

test("the 18-and-over rule holds on the birthday and fails the day before", () => {
  const ok = { ...blank, first_name: "A", last_name: "B", email: "a@b.co", phone: "3145550142", heard_about: "member" as const, privacy_notice_accepted: true };

  expect(validate({ ...ok, date_of_birth: "2008-12-14" }, TODAY)).toEqual({});
  expect(validate({ ...ok, date_of_birth: "2008-12-15" }, TODAY).date_of_birth).toBe("You must be 18 or older to apply.");
});

test("the cutoff date handles 29 February and formats local dates", () => {
  expect(latestBirthDate(new Date(2028, 1, 29))).toBe("2010-02-28");
  expect(latestBirthDate(TODAY)).toBe("2008-12-14");
  expect(isoDate(new Date(2026, 0, 5))).toBe("2026-01-05");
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

test("the date picker stops at the latest eligible birth date", () => {
  render(<NewMembershipForm />);

  const picker = screen.getByLabelText("Date of Birth") as HTMLInputElement;
  expect(picker.max).toBe(latestBirthDate(new Date()));
  expect(picker.min).toBe("1900-01-01");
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
    date_of_birth: "1990-05-17",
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
