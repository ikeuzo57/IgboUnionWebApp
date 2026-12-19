"use client";

import { useActionState } from "react";

import { verifyCode, type CodeState } from "@/app/(auth)/auth/verify-code/actions";
import type { Authenticator } from "@/lib/supabase/factors";

import { FIELD, PRIMARY_BUTTON } from "./AuthCard";
import { CodeField } from "./CodeField";

export function VerifyCodeForm({ authenticators, next }: { authenticators: Authenticator[]; next: string }) {
  const [state, action, pending] = useActionState<CodeState, FormData>(verifyCode, {});
  return (
    <form action={action} noValidate className="space-y-4">
      <input type="hidden" name="next" value={next} />
      {authenticators.length > 1 ? (
        <div>
          <label htmlFor="factor" className="block text-sm font-semibold">
            Authenticator
          </label>
          <select id="factor" name="factor_id" className={FIELD}>
            {authenticators.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <input type="hidden" name="factor_id" value={authenticators[0]?.id ?? ""} />
      )}
      <CodeField describedBy={state.error ? "code-error" : undefined} />
      {state.error ? (
        <p id="code-error" role="alert" className="text-sm text-brand-red">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className={PRIMARY_BUTTON}>
        {pending ? "Checking…" : "Verify"}
      </button>
    </form>
  );
}
