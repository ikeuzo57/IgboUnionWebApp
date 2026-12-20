"use client";

import { useActionState } from "react";

import { REJECT_REASON_MAX, type ApplicationStatus } from "@/api/types";
import { rejectApplication, type RejectState } from "@/app/admin/applications/[id]/actions";
import { FIELD } from "@/components/auth/AuthCard";

export function RejectForm({ id, status }: { id: string; status: ApplicationStatus }) {
  const [state, action, pending] = useActionState<RejectState, FormData>(rejectApplication, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="seen_status" value={status} />
      <label className="block text-sm font-semibold">
        Reason for rejecting (officers only)
        <textarea name="reason" required maxLength={REJECT_REASON_MAX} rows={3} defaultValue={state.reason} className={FIELD} />
      </label>
      {state.error ? (
        <p role="alert" className="text-sm text-brand-red">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="rounded-md border border-brand-red px-4 py-2 text-sm font-semibold text-brand-red hover:bg-brand-red-soft disabled:opacity-60">
        Reject Application
      </button>
    </form>
  );
}
