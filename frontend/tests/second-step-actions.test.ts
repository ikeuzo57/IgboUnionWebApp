// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";

type Factor = { id: string; factor_type: string; status: string; friendly_name?: string };

let factors: Factor[] = [];
let aal = "aal1";
let signedInNow = true;
const mfa = {
  listFactors: vi.fn(async () => ({ data: { all: factors }, error: null })),
  challengeAndVerify: vi.fn(),
  enroll: vi.fn(),
  unenroll: vi.fn(),
};
const refreshSession = vi.fn();
const signOutCall = vi.fn(async () => ({ error: null }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabase: async () => ({
    auth: { getClaims: async () => ({ data: signedInNow ? { claims: { aal } } : null }), mfa, refreshSession, signOut: signOutCall },
  }),
}));
let officer = true;
vi.mock("@/services/session", () => ({ getMe: async () => ({ mfa_required: officer }) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], delete: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));

import { removeAuthenticator } from "@/app/(auth)/account/actions";
import { confirmEnrolment, startEnrolment } from "@/app/(auth)/auth/enrol/actions";
import { verifyCode } from "@/app/(auth)/auth/verify-code/actions";

const verified = (id: string): Factor => ({ id, factor_type: "totp", status: "verified", friendly_name: `App ${id}` });
const unfinished = (id: string): Factor => ({ id, factor_type: "totp", status: "unverified" });
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

beforeEach(() => {
  factors = [];
  aal = "aal1";
  signedInNow = true;
  officer = true;
  mfa.challengeAndVerify.mockResolvedValue({ error: null });
  mfa.enroll.mockResolvedValue({ data: { id: "new", totp: { qr_code: "data:image/svg+xml;utf-8,<svg/>", secret: "KEY" } }, error: null });
  mfa.unenroll.mockResolvedValue({ error: null });
  refreshSession.mockResolvedValue({ error: null });
});
afterEach(() => vi.clearAllMocks());

// --- entering the code at sign-in ---

test("a right code goes on to the page asked for", async () => {
  factors = [verified("a")];

  await expect(verifyCode({}, form({ factor_id: "a", code: "123 456", next: "/events" }))).rejects.toThrow("redirect:/events");

  expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: "a", code: "123456" });
});

test("a wrong code is refused without saying more", async () => {
  factors = [verified("a")];
  mfa.challengeAndVerify.mockResolvedValue({ error: { status: 422 } });

  expect((await verifyCode({}, form({ factor_id: "a", code: "000000" }))).error).toMatch(/did not work/);
});

test.each([["12345"], ["1234567"], ["abcdef"], [""]])("anything that is not six digits is not sent to Supabase: %j", async (code) => {
  factors = [verified("a")];

  expect((await verifyCode({}, form({ factor_id: "a", code }))).error).toMatch(/6-digit/);
  expect(mfa.challengeAndVerify).not.toHaveBeenCalled();
});

test("only the person's own confirmed authenticator can be used", async () => {
  factors = [verified("a"), unfinished("planted")];

  for (const factor_id of ["planted", "someone-else", ""]) {
    expect((await verifyCode({}, form({ factor_id, code: "123456" }))).error).toMatch(/did not work/);
  }
  expect(mfa.challengeAndVerify).not.toHaveBeenCalled();
});

test("a signed-out person is sent to sign in", async () => {
  signedInNow = false;

  await expect(verifyCode({}, form({ factor_id: "a", code: "123456" }))).rejects.toThrow("redirect:/login");
});

// --- setting one up ---

test("starting clears unfinished setups and returns the QR code and key", async () => {
  factors = [unfinished("old")];

  const state = await startEnrolment();

  expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: "old" });
  expect(state).toMatchObject({ factorId: "new", key: "KEY" });
  expect(mfa.enroll.mock.calls[0][0]).toMatchObject({ factorType: "totp", issuer: "Igbo Union of Saint Louis" });
});

test("adding another needs the existing one first", async () => {
  factors = [verified("a")];

  await expect(startEnrolment()).rejects.toThrow("redirect:/auth/verify-code");
  await expect(confirmEnrolment({}, form({ factor_id: "planted", code: "123456" }))).rejects.toThrow("redirect:/auth/verify-code");
  expect(mfa.enroll).not.toHaveBeenCalled();
  expect(mfa.challengeAndVerify).not.toHaveBeenCalled();
});

test("there is a limit to how many", async () => {
  factors = [verified("a"), verified("b"), verified("c")];
  aal = "aal2";

  expect((await startEnrolment()).error).toMatch(/most authenticators/);
  expect(mfa.enroll).not.toHaveBeenCalled();
});

test("confirming turns it on and deletes any other unfinished setup, such as one planted earlier", async () => {
  factors = [unfinished("mine"), unfinished("planted")];

  await expect(confirmEnrolment({}, form({ factor_id: "mine", code: "123456", next: "/account" }))).rejects.toThrow("redirect:/account");

  expect(mfa.challengeAndVerify).toHaveBeenCalledWith({ factorId: "mine", code: "123456" });
  expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: "planted" });
});

test("a setup planted while the code is being checked is deleted too", async () => {
  factors = [unfinished("mine")];
  mfa.challengeAndVerify.mockImplementation(async () => {
    factors = [verified("mine"), unfinished("planted-during-check")];
    return { error: null };
  });

  await expect(confirmEnrolment({}, form({ factor_id: "mine", code: "123456" }))).rejects.toThrow("redirect:/account");

  expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: "planted-during-check" });
});

test("entering a code at sign-in also deletes unfinished setups", async () => {
  factors = [verified("a"), unfinished("planted")];

  await expect(verifyCode({}, form({ factor_id: "a", code: "123456" }))).rejects.toThrow("redirect:/account");

  expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: "planted" });
});

test("a failed delete is noted and does not stop the person signing in", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  factors = [verified("a"), unfinished("planted")];
  mfa.unenroll.mockResolvedValue({ error: { status: 500 } });

  await expect(verifyCode({}, form({ factor_id: "a", code: "123456" }))).rejects.toThrow("redirect:/account");

  expect(warn).toHaveBeenCalledOnce();
  expect(warn.mock.calls[0].join(" ")).not.toContain("planted");
  warn.mockRestore();
});

test("a wrong code at setup changes nothing else", async () => {
  factors = [unfinished("mine"), unfinished("other")];
  mfa.challengeAndVerify.mockResolvedValue({ error: { status: 422 } });

  expect((await confirmEnrolment({}, form({ factor_id: "mine", code: "123456" }))).error).toMatch(/did not work/);
  expect(mfa.unenroll).not.toHaveBeenCalled();
});

test("an id that is not an unfinished setup of this person cannot be confirmed", async () => {
  factors = [unfinished("mine")];

  expect((await confirmEnrolment({}, form({ factor_id: "not-mine", code: "123456" }))).error).toMatch(/out of date/);
  expect(mfa.challengeAndVerify).not.toHaveBeenCalled();
});

// --- removing one ---

test("removing needs the second step to have been passed", async () => {
  factors = [verified("a"), verified("b")];

  await expect(removeAuthenticator(form({ factor_id: "a" }))).rejects.toThrow("redirect:/auth/verify-code");
  expect(mfa.unenroll).not.toHaveBeenCalled();
});

test("a backup can be removed, and the session is renewed", async () => {
  factors = [verified("a"), verified("b")];
  aal = "aal2";

  await expect(removeAuthenticator(form({ factor_id: "b" }))).rejects.toThrow("redirect:/account");

  expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: "b" });
  expect(refreshSession).toHaveBeenCalled();
});

test("if the session cannot be renewed after a removal, the person is signed out", async () => {
  factors = [verified("a"), verified("b")];
  aal = "aal2";
  refreshSession.mockResolvedValue({ error: { status: 503 } });

  await expect(removeAuthenticator(form({ factor_id: "b" }))).rejects.toThrow("redirect:/");
  expect(signOutCall).toHaveBeenCalled();
});

test("an officer cannot remove their only authenticator", async () => {
  factors = [verified("a")];
  aal = "aal2";

  await expect(removeAuthenticator(form({ factor_id: "a" }))).rejects.toThrow("redirect:/account?notice=last");
  expect(mfa.unenroll).not.toHaveBeenCalled();
});

test("a member may turn it off again", async () => {
  factors = [verified("a")];
  aal = "aal2";
  officer = false;

  await expect(removeAuthenticator(form({ factor_id: "a" }))).rejects.toThrow("redirect:/account");
  expect(mfa.unenroll).toHaveBeenCalledWith({ factorId: "a" });
});

test("someone else's factor id removes nothing", async () => {
  factors = [verified("a"), verified("b")];
  aal = "aal2";

  await expect(removeAuthenticator(form({ factor_id: "not-mine" }))).rejects.toThrow("redirect:/account");
  expect(mfa.unenroll).not.toHaveBeenCalled();
});
