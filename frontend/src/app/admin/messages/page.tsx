import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { MessageState } from "@/components/admin/MessageState";
import { MESSAGE_NOTICES, MESSAGE_VIEWS, messageViewFrom, type MessageView } from "@/content/admin-messages";
import { formatDay } from "@/lib/format";
import { PAGE_SIZE, canOpen, pageFrom } from "@/lib/portal";
import { listMessages } from "@/services/admin-messages";
import { portalUser } from "@/services/portal";
import { noticeFor } from "@/lib/notices";

export const metadata: Metadata = { title: "Contact Messages | Igbo Union of Saint Louis" };

const SECTION = "/admin/messages";
const listUrl = (view: MessageView, page = 1) => `${SECTION}?view=${view}${page > 1 ? `&page=${page}` : ""}`;

export default async function AdminMessagesPage({ searchParams }: { searchParams: Promise<{ view?: string; page?: string; notice?: string }> }) {
  const query = await searchParams;
  const view = messageViewFrom(query.view);
  const page = pageFrom(query.page);
  const me = await portalUser(SECTION);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const messages = await listMessages(view, page);
  if (!messages) redirect(`/login?next=${encodeURIComponent(SECTION)}`);
  const pages = Math.max(1, Math.ceil(messages.total / PAGE_SIZE));
  const notice = noticeFor(MESSAGE_NOTICES, query.notice);
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title="Contact Messages" intro="Messages sent through the Contact page. They are private: please do not share them.">
      {notice ? (
        <p role={notice.good ? "status" : "alert"} className={`mb-4 rounded-md p-3 text-sm ${notice.good ? "bg-brand-green-soft" : "bg-brand-red-soft text-brand-red"}`}>
          {notice.text}
        </p>
      ) : null}
      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {MESSAGE_VIEWS.map((item) => (
          <Link
            key={item.value}
            href={listUrl(item.value)}
            prefetch={false}
            aria-current={item.value === view ? "true" : undefined}
            className={`rounded-full border px-4 py-1 text-sm font-semibold ${item.value === view ? "border-brand-green bg-brand-green text-white" : "border-gray-300 text-muted"}`}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      {messages.items.length === 0 ? (
        <p className="mt-6 text-muted">No messages to show.</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-4 py-3">From</th>
                <th scope="col" className="px-4 py-3">Subject</th>
                <th scope="col" className="hidden px-4 py-3 sm:table-cell">Received</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {messages.items.map((item) => (
                <tr key={item.id} className="border-t border-gray-100">
                  <td className="break-words px-4 py-3">
                    <span className={item.status === "new" ? "font-semibold" : ""}>{item.name}</span>
                    <span className="block break-all text-xs text-muted">{item.email}</span>
                  </td>
                  <td className={`break-words px-4 py-3 ${item.status === "new" ? "font-semibold" : ""}`}>{item.subject}</td>
                  <td className="hidden whitespace-nowrap px-4 py-3 sm:table-cell">{formatDay(item.created_at)}</td>
                  <td className="px-4 py-3">
                    <MessageState status={item.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`${SECTION}/${item.id}`}
                      prefetch={false}
                      aria-label={`Open the message from ${item.name}`}
                      className="rounded-md border border-brand-green px-3 py-1 font-semibold text-brand-green hover:bg-brand-green-soft"
                    >
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 || page > 1 ? (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? (
            <Link href={listUrl(view, Math.min(page - 1, pages))} prefetch={false} className="font-semibold text-brand-green underline">
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={listUrl(view, page + 1)} prefetch={false} className="font-semibold text-brand-green underline">
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </PortalShell>
  );
}
