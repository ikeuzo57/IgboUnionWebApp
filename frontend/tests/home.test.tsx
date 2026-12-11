import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";

import Home from "@/app/page";
import { GET } from "@/app/health/route";

afterEach(cleanup);

test("home page shows the organization name", () => {
  render(<Home />);

  expect(screen.getByRole("heading", { name: "Igbo Union of Saint Louis" })).toBeDefined();
});

test("health route reports ok", async () => {
  const response = GET();

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});
