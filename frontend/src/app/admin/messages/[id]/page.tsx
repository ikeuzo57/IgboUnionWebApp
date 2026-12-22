import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { MessageState } from "@/components/admin/MessageState";
import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { formatStart } from "@/lib/format";
import { UUID_SHAPE, canOpen } from "@/lib/portal";
import { openMessage } from "@/services/admin-messages";
import { portalUser } from "@/services/portal";

import { setMessageStatus } from "../actions";

export const metadata: Metadata = { title: "Message | Igbo Union of Saint Louis" };

const SECTION = "/admin/messages";
// The address was checked by the API; this only makes sure nothing odd ends up in a link.
const MAILABLE = /^[^\s<>"'?&#%,;]+@[^\s<>"'?&#%,;]+$/;

export default async function AdminMessagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_SHAPE.test(id)) notFound();
  const me = await portalUser(`${SECTION}/${id}`);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  // Opening records who read it, and a new message becomes read.
  const { status, data: message } = await openMessage(id);
  if (status === 401) redirect(`/login?next=${encodeURIComponent(`${SECTION}/${id}`)}`);
  if (!message) notFound();
  const reply = MAILABLE.test(message.email) ? `mailto:${message.email}?subject=${encodeURIComponent(`Re: ${message.subject}`)}` : null;
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title={message.subject}>
      <p className="text-sm">
        <Link href={SECTION} prefetch={false} className="font-semibold text-brand-green underline">
          Back to all messages
        </Link>
      </p>
      <div className="mt-4 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[8rem_1fr]">
          <dt className="font-semibold">From</dt>
          <dd className="break-words">{message.name}</dd>
          <dt className="font-semibold">Email</dt>
          <dd className="break-all">{message.email}</dd>
          <dt className="font-semibold">Received</dt>
          <dd>{formatStart(message.created_at)}</dd>
          <dt className="font-semibold">Status</dt>
          <dd>
            <MessageState status={message.status} />
          </dd>
        </dl>
        {/* Plain text only: React shows it as text, and the line breaks are kept. */}
        <p className="mt-6 whitespace-pre-wrap break-words border-t border-gray-100 pt-4">{message.message}</p>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {reply ? (
          <a href={reply} className="rounded-md bg-brand-green px-4 py-2 text-sm font-semibold text-white hover:bg-brand-green-dark">
            Reply by email
          </a>
        ) : null}
        {message.status !== "archived" ? (
          <form action={setMessageStatus}>
            <input type="hidden" name="id" value={message.id} />
            <input type="hidden" name="seen_status" value={message.status} />
            <input type="hidden" name="status" value="archived" />
            <button type="submit" className="rounded-md border border-brand-red px-4 py-2 text-sm font-semibold text-brand-red hover:bg-brand-red-soft">
              Archive
            </button>
          </form>
        ) : null}
        {message.status !== "new" ? (
          <form action={setMessageStatus}>
            <input type="hidden" name="id" value={message.id} />
            <input type="hidden" name="seen_status" value={message.status} />
            <input type="hidden" name="status" value="new" />
            <button type="submit" className="rounded-md border border-brand-green px-4 py-2 text-sm font-semibold text-brand-green hover:bg-brand-green-soft">
              Mark as new
            </button>
          </form>
        ) : null}
      </div>
      <p className="mt-4 text-xs text-muted">Replying opens your own email program. Nothing is sent from this site.</p>
    </PortalShell>
  );
}
