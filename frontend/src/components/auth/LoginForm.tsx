"use client";

import { useActionState } from "react";

import { signIn, type LoginState } from "@/app/(auth)/login/actions";

import { FIELD, PRIMARY_BUTTON } from "./AuthCard";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, {});
  const described = state.error ? "login-error" : undefined;
  return (
    <form action={action} noValidate className="space-y-4">
      <input type="hidden" name="next" value={next} />
      <div>
        <label htmlFor="login-email" className="block text-sm font-semibold">
          Email Address
        </label>
        <input
          id="login-email"
          name="email"
          type="email"
          autoComplete="username"
          defaultValue={state.email}
          maxLength={254}
          required
          aria-describedby={described}
          className={FIELD}
        />
      </div>
      <div>
        <label htmlFor="login-password" className="block text-sm font-semibold">
          Password
        </label>
        <input
          id="login-password"
          name="password"
          type="password"
          autoComplete="current-password"
          maxLength={200}
          required
          aria-describedby={described}
          className={FIELD}
        />
      </div>
      {state.error ? (
        <p id="login-error" role="alert" className="text-sm text-brand-red">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className={PRIMARY_BUTTON}>
        {pending ? "Signing in…" : "Sign In"}
      </button>
    </form>
  );
}
