"use client";

import { useActionState } from "react";

import { PAY_METHODS } from "@/api/types";
import { savePayment, type PaymentFormState, type PaymentFormValues } from "@/app/admin/dues/actions";
import { FIELD } from "@/components/auth/AuthCard";
import { METHOD_LABELS } from "@/content/admin-dues";

export function RecordPaymentForm({ memberId, today, registrationOwed }: { memberId: string; today: string; registrationOwed: boolean }) {
  const [state, action, pending] = useActionState<PaymentFormState, FormData>(savePayment, {});
  const EMPTY: PaymentFormValues = { received_on: today, method: "", reference: "", registration: "", superfund: "", dues: "" };
  // After a refusal the form shows what was typed.
  const values = state.values ?? EMPTY;
  return (
    <form action={action} className="space-y-3 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
      <h2 className="font-bold">Record a payment</h2>
      <p className="text-muted">It is saved as waiting. A different officer has to approve it before it counts.</p>
      <input type="hidden" name="id" value={memberId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block font-semibold">
          Date received
          <input type="date" name="received_on" required defaultValue={values.received_on} className={FIELD} />
        </label>
        <label className="block font-semibold">
          How it was paid
          <select name="method" required defaultValue={values.method} className={FIELD}>
            <option value="" disabled>
              Select one
            </option>
            {PAY_METHODS.map((method) => (
              <option key={method} value={method}>
                {METHOD_LABELS[method]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block font-semibold">
        Reference, such as a check number (optional)
        <input name="reference" maxLength={60} defaultValue={values.reference} className={FIELD} />
      </label>
      <div className={`grid gap-4 ${registrationOwed ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        {registrationOwed ? (
          <label className="block font-semibold">
            Registration ($)
            <input name="registration" inputMode="decimal" placeholder="0.00" defaultValue={values.registration} className={FIELD} />
          </label>
        ) : null}
        <label className="block font-semibold">
          Superfund ($)
          <input name="superfund" inputMode="decimal" placeholder="0.00" defaultValue={values.superfund} className={FIELD} />
        </label>
        <label className="block font-semibold">
          Dues ($)
          <input name="dues" inputMode="decimal" placeholder="0.00" defaultValue={values.dues} className={FIELD} />
        </label>
      </div>
      {state.duplicate ? (
        <label className="flex items-start gap-2 font-semibold">
          <input type="checkbox" name="allow_duplicate" className="mt-1 h-4 w-4 accent-brand-green" />
          Record it anyway, I know it is not a repeat.
        </label>
      ) : null}
      {state.error ? (
        <p role="alert" className="text-brand-red">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark disabled:opacity-60">
        Record Payment
      </button>
    </form>
  );
}
