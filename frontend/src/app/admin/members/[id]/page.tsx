import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { MemberState } from "@/components/admin/MemberState";
import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { FIELD } from "@/components/auth/AuthCard";
import { MEMBER_NOTE_MAX } from "@/api/types";
import { CHANGE_LABELS, MARITAL_LABELS, MEMBER_NOTICES, NOT_GIVEN } from "@/content/admin-members";
import { MONTH_NAMES } from "@/content/join";
import { formatDay } from "@/lib/format";
import { UUID_SHAPE, canOpen } from "@/lib/portal";
import { getMember } from "@/services/admin-members";
import { portalUser } from "@/services/portal";

import { setMemberMaritalStatus, setMemberStatus } from "../actions";
import { noticeFor } from "@/lib/notices";

export const metadata: Metadata = { title: "Member | Igbo Union of Saint Louis" };

const SECTION = "/admin/members";

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-bold">{label}</dt>
      <dd className="break-words text-muted">{children}</dd>
    </div>
  );
}

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }> };

export default async function AdminMemberPage({ params, searchParams }: Props) {
  const { id } = await params;
  if (!UUID_SHAPE.test(id)) notFound();
  const me = await portalUser(`${SECTION}/${id}`);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const member = await getMember(id);
  if (!member) notFound();
  const notice = noticeFor(MEMBER_NOTICES, (await searchParams).notice);
  const active = member.status === "active";
  const other = member.marital_status === "married" ? "single" : "married";
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title={`${member.first_name} ${member.last_name}`}>
      <p className="text-sm">
        <Link href={SECTION} prefetch={false} className="font-semibold text-brand-green underline">
          Back to all members
        </Link>
      </p>
      {notice ? (
        <p role={notice.good ? "status" : "alert"} className={`mt-4 rounded-md p-3 text-sm ${notice.good ? "bg-brand-green-soft" : "bg-brand-red-soft text-brand-red"}`}>
          {notice.text}
        </p>
      ) : null}
      <section className="mt-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <Item label="Member number">{member.member_no}</Item>
          <Item label="Status">
            <MemberState status={member.status} />
          </Item>
          <Item label="Joined">{formatDay(member.joined_at)}</Item>
          <Item label="Portal account">{member.has_account ? "Signed up" : "Not yet activated"}</Item>
          <Item label="Email">{member.email}</Item>
          <Item label="Phone">{member.phone}</Item>
          <Item label="Marital status">
            {member.marital_status ? (
              MARITAL_LABELS[member.marital_status]
            ) : (
              <span className="rounded bg-brand-gold-soft px-2 py-0.5 text-xs font-semibold text-brand-gold-dark">{NOT_GIVEN}: set it, because dues depend on it</span>
            )}
          </Item>
          <Item label="Birthday">{`${MONTH_NAMES[member.birth_month - 1]} ${member.birth_day}`}</Item>
        </dl>
      </section>
      {member.history.length > 0 ? (
        <section aria-labelledby="history" className="mt-6 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
          <h2 id="history" className="font-bold">
            Changes and reasons
          </h2>
          <ul className="mt-2 space-y-2">
            {member.history.map((change, index) => (
              <li key={`${index}-${change.created_at}`}>
                <span className="font-semibold">{CHANGE_LABELS[change.kind]}</span> on {formatDay(change.created_at)}
                <span className="block whitespace-pre-line break-words text-muted">{change.note}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {member.is_own ? <p className="mt-4 text-sm text-muted">This is your own record. You cannot change it.</p> : null}
      {member.can_change ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <form action={setMemberMaritalStatus} className="space-y-3 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
            <h2 className="font-bold">{member.marital_status ? "Correct marital status" : "Set marital status"}</h2>
            <input type="hidden" name="id" value={member.id} />
            <input type="hidden" name="seen_marital_status" value={member.marital_status ?? ""} />
            <label className="block font-semibold">
              Marital status
              <select name="marital_status" defaultValue={member.marital_status ? other : ""} required className={FIELD}>
                <option value="" disabled>
                  Select one
                </option>
                <option value="single">Single</option>
                <option value="married">Married</option>
              </select>
            </label>
            <label className="block font-semibold">
              Reason (kept for officers, not in the audit log)
              <textarea name="note" required rows={3} maxLength={MEMBER_NOTE_MAX} className={FIELD} />
            </label>
            <button type="submit" className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark">
              Save marital status
            </button>
          </form>
          <form action={setMemberStatus} className="space-y-3 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
            <h2 className="font-bold">{active ? "Make inactive" : "Make active again"}</h2>
            <input type="hidden" name="id" value={member.id} />
            <input type="hidden" name="seen_status" value={member.status} />
            <input type="hidden" name="status" value={active ? "inactive" : "active"} />
            <label className="block font-semibold">
              Reason
              <textarea name="note" required rows={3} maxLength={MEMBER_NOTE_MAX} className={FIELD} />
            </label>
            <button
              type="submit"
              className={`rounded-md px-4 py-2 font-semibold ${active ? "border border-brand-red text-brand-red hover:bg-brand-red-soft" : "bg-brand-green text-white hover:bg-brand-green-dark"}`}
            >
              {active ? "Mark inactive" : "Mark active"}
            </button>
            <p className="text-xs text-muted">Nothing is deleted. Inactive members are left out of the Home page count.</p>
          </form>
        </div>
      ) : null}
    </PortalShell>
  );
}
