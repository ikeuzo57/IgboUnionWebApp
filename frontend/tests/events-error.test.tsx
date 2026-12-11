import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import EventsError from "@/app/events/error";

afterEach(cleanup);

test("tells the visitor to try again without technical details", () => {
  const reset = vi.fn();
  render(<EventsError error={new Error("connect ECONNREFUSED 10.0.0.5:8000")} reset={reset} />);

  expect(screen.getByRole("alert").textContent).not.toContain("ECONNREFUSED");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(reset).toHaveBeenCalledOnce();
});
