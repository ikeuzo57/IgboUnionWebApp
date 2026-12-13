import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";

import AboutPage from "@/app/about/page";
import { PILLARS } from "@/content/about";

afterEach(cleanup);

test("has one h1, the story, the quote, the pillars and the vision", () => {
  render(<AboutPage />);

  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(screen.getByRole("heading", { level: 2, name: "Our Story" })).toBeDefined();
  expect(screen.getByRole("heading", { level: 2, name: "Our Vision" })).toBeDefined();
  expect(screen.getByRole("blockquote")).toBeDefined();
  for (const pillar of PILLARS) {
    expect(screen.getByRole("heading", { level: 3, name: pillar.title })).toBeDefined();
  }
});

test("every section menu link jumps to a section that exists", () => {
  const { container } = render(<AboutPage />);

  const links = within(screen.getByRole("navigation", { name: "About sections" })).getAllByRole("link");
  expect(links.length).toBeGreaterThan(0);
  for (const link of links) {
    const id = link.getAttribute("href")!.slice(1);
    expect(container.querySelector(`section#${id}`)).not.toBeNull();
  }
});

test("sections without approved text are not shown", () => {
  render(<AboutPage />);

  for (const name of ["Our Mission & Vision", "Our Values", "History & Heritage", "Leadership", "Community Impact"]) {
    expect(screen.queryByText(name)).toBeNull();
  }
});
