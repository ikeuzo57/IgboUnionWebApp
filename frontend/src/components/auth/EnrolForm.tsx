"use client";

import { useActionState } from "react";

import { confirmEnrolment, startEnrolment, type ConfirmState, type StartState } from "@/app/(auth)/auth/enrol/actions";

import { PRIMARY_BUTTON } from "./AuthCard";
import { CodeField } from "./CodeField";

export function EnrolForm({ next }: { next: string }) {
  const [started, start, starting] = useActionState<StartState>(startEnrolment, {});
  const [confirmed, confirm, confirming] = useActionState<ConfirmState, FormData>(confirmEnrolment, {});

  // Nothing is created by merely opening the page: the person asks for the QR code.
  if (!started.factorId) {
    return (
      <form action={start} className="space-y-4">
        <p className="text-sm">
          You need an authenticator app on your phone, such as Google Authenticator or Microsoft Authenticator.
        </p>
        {started.error ? (
          <p role="alert" className="text-sm text-brand-red">
            {started.error}
          </p>
        ) : null}
        <button type="submit" disabled={starting} className={PRIMARY_BUTTON}>
          {starting ? "Preparing…" : "Show my QR code"}
        </button>
      </form>
    );
  }
  return (
    <form action={confirm} noValidate className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>In your authenticator app, add an account and scan this code.</li>
        <li>Enter the 6-digit code the app shows.</li>
      </ol>
      {/* A data: image made by Supabase for this person only; next/image has nothing to do with it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={started.qr} alt="QR code for your authenticator app" width={200} height={200} className="mx-auto" />
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold text-brand-green">Cannot scan? Type this key instead</summary>
        <p className="mt-2 select-all break-all rounded-md bg-gray-100 p-2 font-mono">{started.key}</p>
      </details>
      <input type="hidden" name="factor_id" value={started.factorId} />
      <input type="hidden" name="next" value={next} />
      <CodeField describedBy={confirmed.error ? "enrol-error" : undefined} />
      {confirmed.error ? (
        <p id="enrol-error" role="alert" className="text-sm text-brand-red">
          {confirmed.error}
        </p>
      ) : null}
      <button type="submit" disabled={confirming} className={PRIMARY_BUTTON}>
        {confirming ? "Checking…" : "Turn on second step"}
      </button>
    </form>
  );
}
