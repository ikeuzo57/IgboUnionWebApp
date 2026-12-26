import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { RejectForm } from "@/components/admin/RejectForm";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { MATCH_LABELS, NOTICES } from "@/content/admin";
import { PAY_METHODS } from "@/api/types";
import { FIELD } from "@/components/auth/AuthCard";
import { METHOD_LABELS, REGISTRATION_FEE, SUPERFUND_TOTAL } from "@/content/admin-dues";
import { HEARD_ABOUT_OPTIONS, MARITAL_LABELS, MONTH_NAMES } from "@/content/join";
import { todayInStLouis } from "@/lib/money";
import { formatDay } from "@/lib/format";
import { UUID_SHAPE, canOpen } from "@/lib/portal";
import { getApplication } from "@/services/applications";
import { portalUser } from "@/services/portal";

import { approveApplication } from "./actions";
import { noticeFor } from "@/lib/notices";

export const metadata: Metadata = { title: "Application | Igbo Union of Saint Louis" };

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-bold">{label}</dt>
      <dd className="break-words text-muted">{children}</dd>
    </div>
  );
}

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }> };

export default async function ApplicationPage({ params, searchParams }: Props) {
  const { id } = await params;
  if (!UUID_SHAPE.test(id)) notFound();
  const me = await portalUser(`/admin/applications/${id}`);
  if (!canOpen(me.permissions, "/admin/applications")) return <NoAccess />;
  const application = await getApplication(id);
  if (!application) notFound();
  const notice = noticeFor(NOTICES, (await searchParams).notice);
  const heard = HEARD_ABOUT_OPTIONS.find((option) => option.value === application.heard_about)?.label ?? application.heard_about;
  return (
    <PortalShell permissions={me.permissions} current="/admin/applications" title={`${application.first_name} ${application.last_name}`}>
      <p className="text-sm">
        <Link href="/admin/applications" prefetch={false} className="font-semibold text-brand-green underline">
          Back to all applications
        </Link>
      </p>
      {notice ? (
        <p role={notice.good ? "status" : "alert"} className={`mt-4 rounded-md p-3 text-sm ${notice.good ? "bg-brand-green-soft" : "bg-brand-red-soft text-brand-red"}`}>
          {notice.text}
        </p>
      ) : null}
      <section className="mt-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <Item label="Status">
            <StatusBadge status={application.status} />
          </Item>
          <Item label="Submitted">{formatDay(application.created_at)}</Item>
          <Item label="Email">
            {application.email}
            <span className="block text-xs">Not verified: anyone could have typed this address.</span>
          </Item>
          <Item label="Phone">{application.phone}</Item>
          <Item label="Marital status">{application.marital_status ? MARITAL_LABELS[application.marital_status] : "Not given"}</Item>
          <Item label="Birthday">{`${MONTH_NAMES[application.birth_month - 1]} ${application.birth_day}`}</Item>
          <Item label="Confirmed 18 or older">{application.adult_confirmed_at ? `Yes, on ${formatDay(application.adult_confirmed_at)}` : "Not asked (age was checked from a date of birth)"}</Item>
          <Item label="How they heard about us">
            {heard}
            {application.heard_about_note ? `: ${application.heard_about_note}` : ""}
          </Item>
          {application.decided_at ? <Item label="Decided">{formatDay(application.decided_at)}</Item> : null}
          {application.decision_note ? (
            <Item label="Reason">
              <span className="whitespace-pre-line">{application.decision_note}</span>
            </Item>
          ) : null}
        </dl>
      </section>
      {application.duplicates.length > 0 ? (
        <section aria-labelledby="duplicates" className="mt-6 rounded-xl border border-brand-gold bg-brand-gold-soft p-6 text-sm">
          <h2 id="duplicates" className="font-bold">
            Possible duplicates
          </h2>
          <ul className="mt-2 space-y-2">
            {application.duplicates.map((other) => (
              <li key={other.id} className="flex flex-wrap items-center gap-2">
                <Link href={`/admin/applications/${other.id}`} prefetch={false} className="font-semibold text-brand-green underline">
                  {other.first_name} {other.last_name}
                </Link>
                <StatusBadge status={other.status} />
                <span className="text-muted">
                  {formatDay(other.created_at)}, same {other.matches.map((match) => MATCH_LABELS[match]).join(" and ")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {application.is_own ? <p className="mt-6 text-sm text-muted">This application uses your own email address, so another officer has to decide it.</p> : null}
      {application.can_approve || application.can_reject ? (
        <section aria-labelledby="decision" className="mt-6 space-y-5 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
          <h2 id="decision" className="font-bold">
            Decision
          </h2>
          {application.can_approve ? (
            <form action={approveApplication} className="space-y-3 text-sm">
              <input type="hidden" name="id" value={application.id} />
              <p className="text-muted">
                Approving makes this person a member. The {REGISTRATION_FEE} registration fee must be received first; they may also pay some of the Superfund ({SUPERFUND_TOTAL}) and dues now, or later.
              </p>
              <label className="flex items-start gap-2 font-semibold">
                <input type="checkbox" name="registration_received" required className="mt-1 h-4 w-4 accent-brand-green" />
                The {REGISTRATION_FEE} registration fee has been received.
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block font-semibold">
                  Date received
                  <input type="date" name="received_on" required defaultValue={todayInStLouis()} className={FIELD} />
                </label>
                <label className="block font-semibold">
                  How it was paid
                  <select name="method" required defaultValue="" className={FIELD}>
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
                <input name="reference" maxLength={60} className={FIELD} />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block font-semibold">
                  Superfund paid now, if any ($)
                  <input name="superfund" inputMode="decimal" placeholder="0.00" className={FIELD} />
                </label>
                <label className="block font-semibold">
                  Dues paid now, if any ($)
                  <input name="dues" inputMode="decimal" placeholder="0.00" className={FIELD} />
                </label>
              </div>
              <button type="submit" className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark">
                Approve Application
              </button>
            </form>
          ) : null}
          {application.can_reject ? <RejectForm id={application.id} status={application.status} /> : null}
        </section>
      ) : null}
    </PortalShell>
  );
}
