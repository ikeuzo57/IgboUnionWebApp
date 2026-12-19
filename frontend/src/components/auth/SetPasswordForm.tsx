"use client";

import { useActionState } from "react";

import { setPassword, type PasswordState } from "@/app/(auth)/auth/set-password/actions";
import { PASSWORD_MIN } from "@/lib/password";

import { FIELD, PRIMARY_BUTTON } from "./AuthCard";

export function SetPasswordForm() {
  const [state, action, pending] = useActionState<PasswordState, FormData>(setPassword, {});
  const described = state.error ? "password-error" : "password-hint";
  return (
    <form action={action} noValidate className="space-y-4">
      <div>
        <label htmlFor="new-password" className="block text-sm font-semibold">
          New Password
        </label>
        <input id="new-password" name="password" type="password" autoComplete="new-password" required aria-describedby={described} className={FIELD} />
        <p id="password-hint" className="mt-1 text-xs text-muted">
          At least {PASSWORD_MIN} characters. A phrase of several words works well.
        </p>
      </div>
      <div>
        <label htmlFor="confirm-password" className="block text-sm font-semibold">
          Confirm Password
        </label>
        <input id="confirm-password" name="confirm" type="password" autoComplete="new-password" required className={FIELD} />
      </div>
      {state.error ? (
        <p id="password-error" role="alert" className="text-sm text-brand-red">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className={PRIMARY_BUTTON}>
        {pending ? "Saving…" : "Save Password"}
      </button>
    </form>
  );
}
