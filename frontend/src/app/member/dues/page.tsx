import type { Metadata } from "next";

import { CheckBadgeIcon } from "@/components/icons";
import { MemberShell } from "@/components/member/MemberShell";
import { NotAMember } from "@/components/member/NotAMember";
import { PaymentStatus } from "@/components/member/PaymentStatus";
import { CHARGE_LABELS, DUES_LABELS, HOW_TO_PAY, METHOD_LABELS } from "@/content/member";
import { dayOnly } from "@/lib/member";
import { formatCents } from "@/lib/money";
import { getMyDashboard, getMyDues, memberUser } from "@/services/member";

export const metadata: Metadata = { title: "My Dues & Payments | Igbo Union of Saint Louis" };

const CARD = "rounded-xl border border-gray-200 bg-white p-5 shadow-sm";
const TH = "pb-2 text-left text-xs font-semibold text-muted";

export default async function MyDuesPage() {
  const me = await memberUser("/member/dues");
  const [dues, dashboard] = await Promise.all([getMyDues(), getMyDashboard()]);
  if (!dues || !dashboard) return <NotAMember />;
  const { member } = dashboard;
  const charges = [
    { key: "registration", ...dues.registration },
    { key: "superfund", ...dues.superfund },
    { key: "dues", ...dues.dues },
  ] as const;
  return (
    <MemberShell first={member.first_name} last={member.last_name} permissions={me.permissions} current="/member/dues">
      <h1 className="font-serif text-3xl font-bold">Dues &amp; Payments</h1>
      <p className="mt-1 text-sm text-muted">Your own account with the Union. Payments are recorded by the Treasurer.</p>

      <section aria-labelledby="status" className={`${CARD} mt-6`}>
        <h2 id="status" className="sr-only">
          Where you stand
        </h2>
        <p className="flex items-center gap-3">
          <CheckBadgeIcon className={`h-10 w-10 ${dues.status === "due" ? "text-brand-gold" : "text-brand-green"}`} />
          <span>
            <span className="block text-xl font-bold">{DUES_LABELS[dues.status]}</span>
            <span className="block text-sm text-muted">
              {dues.status === "current" ? (dues.paid_up_year ? `Paid up for ${dues.paid_up_year}` : "Nothing is owed") : null}
              {dues.status === "due" ? `${formatCents(dues.balance_cents)} owed in all` : null}
              {dues.status === "none" ? "Nothing has been charged yet" : null}
            </span>
          </span>
        </p>
        {dues.pending_cents > 0 ? <p className="mt-3 text-sm text-brand-gold-dark">{formatCents(dues.pending_cents)} is recorded and waiting for a second officer to approve it.</p> : null}
        {dues.credit_cents > 0 ? <p className="mt-3 text-sm text-muted">You have {formatCents(dues.credit_cents)} paid ahead, which reduces your later dues.</p> : null}
      </section>

      <section aria-labelledby="owed" className={`${CARD} mt-6 overflow-x-auto`}>
        <h2 id="owed" className="font-bold">
          What you owe
        </h2>
        <table className="mt-3 w-full min-w-[28rem] text-sm">
          <thead>
            <tr>
              <th scope="col" className={TH}>Charge</th>
              <th scope="col" className={`${TH} text-right`}>Owed</th>
              <th scope="col" className={`${TH} text-right`}>Paid</th>
              <th scope="col" className={`${TH} text-right`}>Balance</th>
            </tr>
          </thead>
          <tbody>
            {charges.map((charge) => (
              <tr key={charge.key} className="border-t border-gray-100">
                <th scope="row" className="py-2 text-left font-semibold">{CHARGE_LABELS[charge.key]}</th>
                <td className="py-2 text-right">{formatCents(charge.owed_cents)}</td>
                <td className="py-2 text-right">{formatCents(charge.paid_cents)}</td>
                <td className="py-2 text-right font-semibold">{formatCents(charge.balance_cents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {dues.years.length > 0 ? (
          <>
            <h3 className="mt-5 font-semibold">Dues by year</h3>
            <table className="mt-2 w-full min-w-[28rem] text-sm">
              <thead>
                <tr>
                  <th scope="col" className={TH}>Year</th>
                  <th scope="col" className={`${TH} text-right`}>Owed</th>
                  <th scope="col" className={`${TH} text-right`}>Paid</th>
                  <th scope="col" className={`${TH} text-right`}>Balance</th>
                </tr>
              </thead>
              <tbody>
                {dues.years.map((row) => (
                  <tr key={row.year} className="border-t border-gray-100">
                    <th scope="row" className="py-2 text-left font-semibold">{row.year}</th>
                    <td className="py-2 text-right">{formatCents(row.owed_cents)}</td>
                    <td className="py-2 text-right">{formatCents(row.paid_cents)}</td>
                    <td className="py-2 text-right font-semibold">{formatCents(row.balance_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : null}
      </section>

      <section aria-labelledby="history" className={`${CARD} mt-6 overflow-x-auto`}>
        <h2 id="history" className="font-bold">
          My payments
        </h2>
        {dues.payments.length > 0 ? (
          <table className="mt-3 w-full min-w-[32rem] text-sm">
            <thead>
              <tr>
                <th scope="col" className={TH}>Date paid</th>
                <th scope="col" className={TH}>For</th>
                <th scope="col" className={TH}>Method</th>
                <th scope="col" className={`${TH} text-right`}>Amount</th>
                <th scope="col" className={`${TH} pl-4`}>Status</th>
              </tr>
            </thead>
            <tbody>
              {dues.payments.map((payment) => (
                <tr key={payment.id} className="border-t border-gray-100">
                  <td className="py-2">{dayOnly(payment.received_on)}</td>
                  <td className="py-2">{payment.lines.map((line) => CHARGE_LABELS[line.charge]).join(", ")}</td>
                  <td className="py-2">{payment.method ? (METHOD_LABELS[payment.method] ?? payment.method) : ""}</td>
                  <td className="py-2 text-right font-semibold">{formatCents(payment.total_cents)}</td>
                  <td className="py-2 pl-4">
                    <PaymentStatus payment={payment} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mt-3 text-sm text-muted">No payments are recorded yet.</p>
        )}
      </section>

      <section id="how-to-pay" aria-labelledby="pay" className={`${CARD} mt-6`}>
        <h2 id="pay" className="font-bold">
          How to pay your dues
        </h2>
        <p className="mt-2 text-sm text-muted">{HOW_TO_PAY}</p>
      </section>
    </MemberShell>
  );
}
