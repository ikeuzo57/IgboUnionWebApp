import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { DUES_REASON_MAX } from "@/api/types";
import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { FIELD } from "@/components/auth/AuthCard";
import { DUES_NOTICES, KIND_LABELS, METHOD_LABELS } from "@/content/admin-dues";
import { formatDay } from "@/lib/format";
import { formatCents } from "@/lib/money";
import { canOpen } from "@/lib/portal";
import { getApprovals } from "@/services/admin-dues";
import { portalUser } from "@/services/portal";

import { approvePayment, rejectPayment } from "../actions";
import { noticeFor } from "@/lib/notices";

export const metadata: Metadata = { title: "Payments waiting | Igbo Union of Saint Louis" };

const SECTION = "/admin/dues";
const PAGE = `${SECTION}/approvals`;
const day = (value: string) => formatDay(`${value}T12:00:00Z`);

export default async function DuesApprovalsPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const me = await portalUser(PAGE);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const queue = await getApprovals();
  if (!queue) redirect(`/login?next=${encodeURIComponent(PAGE)}`);
  const notice = noticeFor(DUES_NOTICES, (await searchParams).notice);
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title="Payments waiting" intro="Payments and reversals a different officer has to approve before they count.">
      <p className="text-sm">
        <Link href={SECTION} prefetch={false} className="font-semibold text-brand-green underline">
          Back to all dues
        </Link>
      </p>
      {notice ? (
        <p role={notice.good ? "status" : "alert"} className={`mt-4 rounded-md p-3 text-sm ${notice.good ? "bg-brand-green-soft" : "bg-brand-red-soft text-brand-red"}`}>
          {notice.text}
        </p>
      ) : null}
      {queue.items.length === 0 ? (
        <p className="mt-6 text-muted">Nothing is waiting.</p>
      ) : (
        <ul className="mt-4 space-y-4">
          {queue.items.map((item) => (
            <li key={item.id} className="rounded-xl border border-gray-200 bg-white p-4 text-sm shadow-sm">
              <p>
                <span className="font-semibold">{KIND_LABELS[item.kind]}</span> of {formatCents(item.total_cents)} for{" "}
                <Link href={`${SECTION}/${item.member_id}`} prefetch={false} className="font-semibold text-brand-green underline">
                  {item.first_name} {item.last_name}
                </Link>{" "}
                ({item.member_no}) · {day(item.received_on)}
                {item.method ? ` · ${METHOD_LABELS[item.method]}` : ""}
              </p>
              {item.reason ? <p className="mt-1 whitespace-pre-line break-words text-muted">Reason: {item.reason}</p> : null}
              {item.can_decide ? (
                <div className="mt-2 flex flex-wrap items-start gap-3">
                  <form action={approvePayment}>
                    <input type="hidden" name="id" value={item.id} />
                    <button type="submit" className="rounded-md bg-brand-green px-3 py-1 font-semibold text-white hover:bg-brand-green-dark">
                      Approve
                    </button>
                  </form>
                  <form action={rejectPayment} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="id" value={item.id} />
                    <label className="sr-only" htmlFor={`reject-${item.id}`}>
                      Reason for rejecting
                    </label>
                    <input id={`reject-${item.id}`} name="reason" required maxLength={DUES_REASON_MAX} placeholder="Reason for rejecting" className={`${FIELD} mt-0 w-64`} />
                    <button type="submit" className="rounded-md border border-brand-red px-3 py-1 font-semibold text-brand-red hover:bg-brand-red-soft">
                      Reject
                    </button>
                  </form>
                </div>
              ) : (
                <p className="mt-2 text-xs text-muted">{item.entered_by_me ? "You entered this, so a different officer has to approve it." : "You can read this, but you cannot approve it."}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </PortalShell>
  );
}
