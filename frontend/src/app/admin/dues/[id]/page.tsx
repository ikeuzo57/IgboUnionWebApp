import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { DUES_REASON_MAX } from "@/api/types";
import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { RecordPaymentForm } from "@/components/admin/RecordPaymentForm";
import { FIELD } from "@/components/auth/AuthCard";
import { CHARGE_LABELS, DUES_NOTICES, KIND_LABELS, METHOD_LABELS, STATUS_COLOURS, STATUS_LABELS } from "@/content/admin-dues";
import { formatDay } from "@/lib/format";
import { formatCents, todayInStLouis } from "@/lib/money";
import { UUID_SHAPE, canOpen } from "@/lib/portal";
import { getMemberDues } from "@/services/admin-dues";
import { portalUser } from "@/services/portal";

import { approvePayment, rejectPayment, reversePayment } from "../actions";
import { noticeFor } from "@/lib/notices";

export const metadata: Metadata = { title: "Member dues | Igbo Union of Saint Louis" };

const SECTION = "/admin/dues";
// A date with no time of day must not be moved by a time zone.
const day = (value: string) => formatDay(`${value}T12:00:00Z`);

function Row({ label, owed, paid, pending, balance }: { label: string; owed: number; paid: number; pending: number; balance: number }) {
  return (
    <tr className="border-t border-gray-100">
      <th scope="row" className="px-4 py-3 text-left font-semibold">
        {label}
      </th>
      <td className="px-4 py-3 text-right">{formatCents(owed)}</td>
      <td className="px-4 py-3 text-right">{formatCents(paid)}</td>
      <td className="px-4 py-3 text-right font-semibold">
        {formatCents(balance)}
        {pending > 0 ? <span className="block text-xs font-normal text-muted">{formatCents(pending)} waiting</span> : null}
      </td>
    </tr>
  );
}

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ notice?: string }> };

export default async function AdminMemberDuesPage({ params, searchParams }: Props) {
  const { id } = await params;
  if (!UUID_SHAPE.test(id)) notFound();
  const me = await portalUser(`${SECTION}/${id}`);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const dues = await getMemberDues(id);
  if (!dues) notFound();
  const notice = noticeFor(DUES_NOTICES, (await searchParams).notice);
  const { member, registration, superfund } = dues;
  const owedRegistration = registration.owed_cents - registration.paid_cents - registration.pending_cents > 0;
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title={`${member.first_name} ${member.last_name}`} intro={`${member.member_no}${member.status === "inactive" ? " (inactive)" : ""}`}>
      <p className="text-sm">
        <Link href={SECTION} prefetch={false} className="font-semibold text-brand-green underline">
          Back to all dues
        </Link>
        {" · "}
        <Link href={`/admin/members/${member.id}`} prefetch={false} className="font-semibold text-brand-green underline">
          Member record
        </Link>
      </p>
      {notice ? (
        <p role={notice.good ? "status" : "alert"} className={`mt-4 rounded-md p-3 text-sm ${notice.good ? "bg-brand-green-soft" : "bg-brand-red-soft text-brand-red"}`}>
          {notice.text}
        </p>
      ) : null}
      <section aria-labelledby="balances" className="mt-4 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
        <h2 id="balances" className="font-bold">
          Where they stand
        </h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th scope="col" className="px-4 py-2">Charge</th>
                <th scope="col" className="px-4 py-2 text-right">Owed</th>
                <th scope="col" className="px-4 py-2 text-right">Paid</th>
                <th scope="col" className="px-4 py-2 text-right">Balance</th>
              </tr>
            </thead>
            <tbody>
              <Row label={CHARGE_LABELS.registration} owed={registration.owed_cents} paid={registration.paid_cents} pending={registration.pending_cents} balance={registration.balance_cents} />
              <Row label={CHARGE_LABELS.superfund} owed={superfund.owed_cents} paid={superfund.paid_cents} pending={superfund.pending_cents} balance={superfund.balance_cents} />
              <Row label="Dues, all years" owed={dues.dues.owed_cents} paid={dues.dues.paid_cents} pending={dues.dues.pending_cents} balance={dues.dues.balance_cents} />
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-base font-bold">Total owed: {formatCents(dues.total_balance_cents)}</p>
        {dues.dues.carried_forward_cents > 0 ? <p className="mt-1">Of the dues, {formatCents(dues.dues.carried_forward_cents)} is carried forward from earlier years.</p> : null}
        {dues.dues.credit_cents > 0 ? <p className="mt-1">{formatCents(dues.dues.credit_cents)} of dues paid ahead is credit toward later years. It does not reduce the Superfund or Registration.</p> : null}
      </section>
      {dues.dues.years.length > 0 ? (
        <section aria-labelledby="years" className="mt-6 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
          <h2 id="years" className="font-bold">
            Dues by year
          </h2>
          <p className="text-muted">Payments go to the oldest year first.</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr>
                  <th scope="col" className="px-4 py-2">Year</th>
                  <th scope="col" className="px-4 py-2 text-right">Owed</th>
                  <th scope="col" className="px-4 py-2 text-right">Paid</th>
                  <th scope="col" className="px-4 py-2 text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {dues.dues.years.map((year) => (
                  <tr key={year.year} className="border-t border-gray-100">
                    <th scope="row" className="px-4 py-2 text-left font-semibold">
                      {year.year}
                    </th>
                    <td className="px-4 py-2 text-right">{formatCents(year.owed_cents)}</td>
                    <td className="px-4 py-2 text-right">{formatCents(year.paid_cents)}</td>
                    <td className="px-4 py-2 text-right font-semibold">{formatCents(year.balance_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <p className="mt-6 rounded-md bg-brand-gold-soft p-3 text-sm">No dues have been added for this member yet. {member.marital_status ? "Use Add Dues for the Year on the Dues page." : "Set their marital status on the member record first: the dues rate depends on it."}</p>
      )}
      {dues.can_record ? (
        <div className="mt-6">
          <RecordPaymentForm memberId={member.id} today={todayInStLouis()} registrationOwed={owedRegistration} />
        </div>
      ) : null}
      <section aria-labelledby="payments" className="mt-6 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
        <h2 id="payments" className="font-bold">
          Payments and corrections
        </h2>
        {dues.payments.length === 0 ? <p className="mt-2 text-muted">Nothing recorded yet.</p> : null}
        <ul className="mt-3 space-y-4">
          {dues.payments.map((payment) => (
            <li key={payment.id} className="border-t border-gray-100 pt-3">
              <p>
                <span className="font-semibold">{KIND_LABELS[payment.kind]}</span> of {formatCents(payment.total_cents)}
                {payment.kind === "reversal" ? " taken back" : ""} · {day(payment.received_on)}
                {payment.method ? ` · ${METHOD_LABELS[payment.method]}` : ""}
                {payment.reference ? ` · ${payment.reference}` : ""}
              </p>
              <p className="mt-1">
                <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${STATUS_COLOURS[payment.status]}`}>{STATUS_LABELS[payment.status]}</span>
                {payment.at_approval ? <span className="ml-2 text-xs text-muted">Taken when the application was approved</span> : null}
                {payment.reversed ? <span className="ml-2 text-xs font-semibold text-brand-red">Reversed</span> : null}
                {payment.reversal_pending ? <span className="ml-2 text-xs text-muted">Reversal waiting for a second officer</span> : null}
              </p>
              {payment.lines.length > 0 ? (
                <p className="mt-1 text-muted">{payment.lines.map((line) => `${CHARGE_LABELS[line.charge]} ${formatCents(line.amount_cents)}`).join(", ")}</p>
              ) : null}
              {payment.reason ? <p className="mt-1 whitespace-pre-line break-words text-muted">Reason: {payment.reason}</p> : null}
              {payment.decision_reason ? <p className="mt-1 whitespace-pre-line break-words text-muted">Rejected because: {payment.decision_reason}</p> : null}
              <div className="mt-2 flex flex-wrap items-start gap-3">
                {payment.can_decide ? (
                  <>
                    <form action={approvePayment}>
                      <input type="hidden" name="id" value={payment.id} />
                      <input type="hidden" name="back" value={member.id} />
                      <button type="submit" className="rounded-md bg-brand-green px-3 py-1 font-semibold text-white hover:bg-brand-green-dark">
                        {payment.kind === "reversal" ? "Approve the reversal" : "Approve"}
                      </button>
                    </form>
                    <form action={rejectPayment} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="id" value={payment.id} />
                      <input type="hidden" name="back" value={member.id} />
                      <label className="sr-only" htmlFor={`reject-${payment.id}`}>
                        Reason for rejecting
                      </label>
                      <input id={`reject-${payment.id}`} name="reason" required maxLength={DUES_REASON_MAX} placeholder="Reason for rejecting" className={`${FIELD} mt-0 w-64`} />
                      <button type="submit" className="rounded-md border border-brand-red px-3 py-1 font-semibold text-brand-red hover:bg-brand-red-soft">
                        Reject
                      </button>
                    </form>
                  </>
                ) : null}
                {payment.status === "pending" && payment.entered_by_me ? <p className="text-xs text-muted">You entered this, so a different officer has to approve it.</p> : null}
                {payment.can_reverse ? (
                  <form action={reversePayment} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="id" value={payment.id} />
                    <input type="hidden" name="back" value={member.id} />
                    <label className="sr-only" htmlFor={`reverse-${payment.id}`}>
                      Reason for reversing
                    </label>
                    {payment.at_approval ? <p className="w-full text-xs text-muted">This was taken when the application was approved. Reversing it leaves the registration fee owing again.</p> : null}
                    <input id={`reverse-${payment.id}`} name="reason" required maxLength={DUES_REASON_MAX} placeholder="Reason for reversing" className={`${FIELD} mt-0 w-64`} />
                    <button type="submit" className="rounded-md border border-brand-red px-3 py-1 font-semibold text-brand-red hover:bg-brand-red-soft">
                      Reverse this payment
                    </button>
                  </form>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </PortalShell>
  );
}
