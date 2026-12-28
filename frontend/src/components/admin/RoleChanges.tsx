import { ROLE_TEXT_MAX, type RoleChange, type RolePerson } from "@/api/types";
import { decideAction } from "@/app/admin/roles/actions";
import { FIELD } from "@/components/auth/AuthCard";
import { KIND_LABELS, STATUS_COLOURS, STATUS_LABELS, roleLabel } from "@/content/admin-roles";
import { formatStart } from "@/lib/format";

// A person by name, or by the start of their sign-in id when they are not a member.
export const personName = (person: RolePerson) => (person.name ? person.name : `Account ${person.user_id.slice(0, 8)}`);

function what(change: RoleChange): string {
  const office = roleLabel(change.role);
  if (change.kind === "handover" && change.from_person) return `${office}: ${personName(change.from_person)} → ${personName(change.target)}`;
  return `${office}: ${personName(change.target)}`;
}

type Props = { changes: RoleChange[]; empty: string };

// The requests as a list. A request that can be decided or taken back shows its buttons.
export function RoleChanges({ changes, empty }: Props) {
  if (changes.length === 0) return <p className="mt-2 text-muted">{empty}</p>;
  return (
    <ul className="mt-2 space-y-3">
      {changes.map((change) => (
        <li key={change.id} className="rounded-xl border border-gray-200 bg-white p-4 text-sm shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{KIND_LABELS[change.kind]}</span>
            <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS_COLOURS[change.status]}`}>{STATUS_LABELS[change.status]}</span>
          </div>
          <p className="mt-1 break-words">{what(change)}</p>
          <p className="mt-1 break-words text-muted">Reason: {change.reason}</p>
          <p className="mt-1 text-xs text-muted">
            Asked by {personName(change.requested_by)} · {formatStart(change.requested_at)}
            {change.status === "pending" ? ` · expires ${formatStart(change.expires_at)}` : ""}
            {change.decided_by ? ` · ${STATUS_LABELS[change.status]} by ${personName(change.decided_by)}` : ""}
          </p>
          {change.decision_note ? <p className="mt-1 break-words text-xs text-muted">Note: {change.decision_note}</p> : null}
          {change.can_decide ? (
            <form action={decideAction} className="mt-3 space-y-2">
              <input type="hidden" name="id" value={change.id} />
              <label className="block font-semibold">
                Note <span className="font-normal text-muted">(needed to reject)</span>
                <input name="note" maxLength={ROLE_TEXT_MAX} className={FIELD} />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="submit" name="decision" value="confirm" aria-label={`Confirm ${what(change)}`} className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark">
                  Confirm
                </button>
                <button type="submit" name="decision" value="reject" aria-label={`Reject ${what(change)}`} className="rounded-md border border-brand-red px-4 py-2 font-semibold text-brand-red hover:bg-brand-red-soft">
                  Reject
                </button>
              </div>
            </form>
          ) : null}
          {change.can_cancel ? (
            <form action={decideAction} className="mt-3">
              <input type="hidden" name="id" value={change.id} />
              <input type="hidden" name="decision" value="cancel" />
              <button type="submit" aria-label={`Take back ${what(change)}`} className="rounded-md border border-gray-300 px-4 py-2 font-semibold hover:bg-gray-50">
                Take Back
              </button>
            </form>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
