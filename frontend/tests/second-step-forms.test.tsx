import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const startEnrolment = vi.fn();
const confirmEnrolment = vi.fn();
const verifyCode = vi.fn();
vi.mock("@/app/(auth)/auth/enrol/actions", () => ({
  startEnrolment: (...a: unknown[]) => startEnrolment(...a),
  confirmEnrolment: (...a: unknown[]) => confirmEnrolment(...a),
}));
vi.mock("@/app/(auth)/auth/verify-code/actions", () => ({ verifyCode: (...a: unknown[]) => verifyCode(...a) }));

import { EnrolForm } from "@/components/auth/EnrolForm";
import { VerifyCodeForm } from "@/components/auth/VerifyCodeForm";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

test("the code field asks the phone for a number and offers the one-time code", () => {
  render(<VerifyCodeForm authenticators={[{ id: "a", name: "My phone" }]} next="/account" />);

  const code = screen.getByLabelText("6-digit code");
  expect(code.getAttribute("inputmode")).toBe("numeric");
  expect(code.getAttribute("autocomplete")).toBe("one-time-code");
  expect(screen.queryByRole("combobox")).toBeNull();
});

test("with more than one authenticator the person chooses", () => {
  render(<VerifyCodeForm authenticators={[{ id: "a", name: "Phone" }, { id: "b", name: "Tablet" }]} next="/account" />);

  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Phone", "Tablet"]);
});

test("nothing is created until the person asks, then the QR code and key appear", async () => {
  startEnrolment.mockResolvedValue({ factorId: "f", qr: "data:image/svg+xml;utf-8,<svg/>", key: "ABCD1234" });
  const { container } = render(<EnrolForm next="/account" />);
  expect(startEnrolment).not.toHaveBeenCalled();

  fireEvent.submit(screen.getByRole("button", { name: "Show my QR code" }).closest("form")!);

  expect((await screen.findByRole("img")).getAttribute("alt")).toContain("QR code");
  expect(screen.getByText("ABCD1234")).toBeTruthy();
  expect((container.querySelector('input[name="factor_id"]') as HTMLInputElement).value).toBe("f");
});
