import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";

import MembershipPage from "@/app/membership/page";
import { BENEFITS } from "@/content/membership";

afterEach(cleanup);

test("has one h1, the benefits and the join section", () => {
  render(<MembershipPage />);

  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(screen.getByRole("heading", { level: 2, name: "Membership Benefits" })).toBeDefined();
  expect(screen.getByRole("heading", { level: 2, name: "Become a Member" })).toBeDefined();
  for (const benefit of BENEFITS) expect(screen.getByText(benefit)).toBeDefined();
});

test("there is a single kind of membership: no types, age brackets or prices", () => {
  const { container } = render(<MembershipPage />);

  expect(screen.queryAllByRole("radio")).toHaveLength(0);
  expect(container.textContent).not.toMatch(/family|student|associate|up to 4/i);
  expect(container.textContent).not.toMatch(/\$\s?\d/);
  expect(container.textContent).not.toMatch(/per year/i);
});

test("states the 18-and-over requirement from the prototype", () => {
  const { container } = render(<MembershipPage />);

  expect(container.textContent).toContain("18 years and above");
});

test("Join Now is inactive and the page collects nothing", () => {
  const { container } = render(<MembershipPage />);

  const join = screen.getByRole("button", { name: "Join Now" }) as HTMLButtonElement;
  expect(join.disabled).toBe(true);
  expect(container.querySelectorAll("input")).toHaveLength(0);
});

test("newsletters are not promised while they are deferred to v2", () => {
  const { container } = render(<MembershipPage />);

  expect(container.textContent).not.toMatch(/newsletter/i);
});
