"use client";

import { useActionState, useState } from "react";

import { ROLE_CHANGE_KINDS, ROLE_TEXT_MAX, type RoleChangeKind, type RoleList, type RolePeoplePage, type RolePerson } from "@/api/types";
import { requestChangeAction, type ChangeFormState } from "@/app/admin/roles/actions";
import { FIELD } from "@/components/auth/AuthCard";
import { KIND_HELP, KIND_LABELS, roleLabel } from "@/content/admin-roles";

type Props = { roles: RoleList; people: RolePeoplePage };

const holderName = (person: RolePerson) => (person.name ? `${person.name} (${person.member_no})` : `Account ${person.user_id.slice(0, 8)} (no member record)`);

// Asks for an office to be given, taken away or handed over. Nothing happens until someone else confirms.
export function RoleChangeForm({ roles, people }: Props) {
  const [state, action, pending] = useActionState<ChangeFormState, FormData>(requestChangeAction, {});
  const values = state.values ?? { kind: "grant", role: "", person: "", from: "", reason: "" };
  const [kind, setKind] = useState<RoleChangeKind>(ROLE_CHANGE_KINDS.find((item) => item === values.kind) ?? "grant");
  const offices = roles.items.filter((office) => office.managed);
  // Everyone who holds an office: they can lose it, or hand it over.
  const holders = offices.flatMap((office) => office.holders.map((holder) => ({ office: office.name, holder })));
  return (
    <form action={action} className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
      <fieldset>
        <legend className="font-semibold">What do you want to do?</legend>
        <div className="mt-2 space-y-2">
          {ROLE_CHANGE_KINDS.map((item) => (
            <label key={item} className="flex items-start gap-2">
              <input type="radio" name="kind" value={item} checked={kind === item} onChange={() => setKind(item)} className="mt-1" />
              <span>
                <span className="font-semibold">{KIND_LABELS[item]}</span>
                <span className="block text-muted">{KIND_HELP[item]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block font-semibold">
        Office
        <select name="role" required defaultValue={values.role} className={FIELD}>
          <option value="">Choose an office</option>
          {offices.map((office) => (
            <option key={office.name} value={office.name}>
              {roleLabel(office.name)}
            </option>
          ))}
        </select>
      </label>
      <label className="block font-semibold">
        {kind === "revoke" ? "Who loses the office" : kind === "handover" ? "Who receives the office" : "Who receives the office"}
        <select name="person" required defaultValue={values.person} className={FIELD}>
          <option value="">Choose a person</option>
          {kind === "revoke" ? null : (
            <optgroup label="Members who can sign in">
              {people.items.map((person) => (
                <option key={person.user_id} value={person.user_id}>
                  {person.name} ({person.member_no})
                </option>
              ))}
            </optgroup>
          )}
          {kind === "revoke" ? (
            <optgroup label="Current office holders">
              {holders.map(({ office, holder }) => (
                <option key={`${office}-${holder.user_id}`} value={holder.user_id}>
                  {holderName(holder)} — {roleLabel(office)}
                </option>
              ))}
            </optgroup>
          ) : null}
        </select>
      </label>
      {kind === "handover" ? (
        <label className="block font-semibold">
          Who gives the office up
          <select name="from" required defaultValue={values.from} className={FIELD}>
            <option value="">Choose a person</option>
            {holders.map(({ office, holder }) => (
              <option key={`${office}-${holder.user_id}`} value={holder.user_id}>
                {holderName(holder)} — {roleLabel(office)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="block font-semibold">
        Reason
        <span className="block font-normal text-muted">Kept with the request for officers. Please do not put personal details here.</span>
        <textarea name="reason" required maxLength={ROLE_TEXT_MAX} rows={3} defaultValue={values.reason} className={FIELD} />
      </label>
      {state.error ? (
        <p role="alert" className="text-brand-red">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark disabled:opacity-60">
        Send for Confirmation
      </button>
    </form>
  );
}
