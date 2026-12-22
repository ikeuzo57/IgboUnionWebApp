import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { FIELD } from "@/components/auth/AuthCard";
import { AUDIT_MAX_PAGE, AUDIT_PAGE_SIZE, actionLabel, actorLabel, describeDetail, filtersFrom, shortId, type AuditFilters } from "@/content/admin-audit";
import { formatStart } from "@/lib/format";
import { canOpen, pageFrom } from "@/lib/portal";
import { listAudit, listAuditActions } from "@/services/admin-audit";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "Audit Log | Igbo Union of Saint Louis" };

const SECTION = "/admin/audit";

function url(filters: AuditFilters, page = 1): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${SECTION}?${query}` : SECTION;
}

type Query = { action?: string; actor?: string; record?: string; from?: string; to?: string; page?: string };

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const { filters, ignored } = filtersFrom(query);
  const page = Math.min(pageFrom(query.page), AUDIT_MAX_PAGE);
  const me = await portalUser(SECTION);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const [log, actions] = await Promise.all([listAudit(filters, page), listAuditActions()]);
  if (!log) redirect(`/login?next=${encodeURIComponent(SECTION)}`);
  const pages = Math.max(1, Math.ceil(log.total / AUDIT_PAGE_SIZE));
  const filtered = Object.keys(filters).length > 0;
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title="Audit Log" intro="Who did what, and when. Entries cannot be changed or deleted. Times are St. Louis time.">
      <form method="get" action={SECTION} className="grid gap-4 rounded-xl border border-gray-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-2 lg:grid-cols-3">
        <label className="block font-semibold">
          Action
          <select name="action" defaultValue={filters.action ?? ""} className={FIELD}>
            <option value="">Any action</option>
            {actions.map((action) => (
              <option key={action} value={action}>
                {actionLabel(action)}
              </option>
            ))}
          </select>
        </label>
        <label className="block font-semibold">
          Done by (account id)
          <input name="actor" maxLength={36} defaultValue={filters.actor ?? ""} className={FIELD} />
        </label>
        <label className="block font-semibold">
          About (record id)
          <input name="record" maxLength={64} defaultValue={filters.record ?? ""} className={FIELD} />
        </label>
        <label className="block font-semibold">
          From day
          <input type="date" name="from" defaultValue={filters.from ?? ""} className={FIELD} />
        </label>
        <label className="block font-semibold">
          To day
          <input type="date" name="to" defaultValue={filters.to ?? ""} className={FIELD} />
        </label>
        <div className="flex items-end gap-3">
          <button type="submit" className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark">
            Filter
          </button>
          {filtered ? (
            <Link href={SECTION} prefetch={false} className="py-2 font-semibold text-brand-green underline">
              Clear filters
            </Link>
          ) : null}
        </div>
      </form>
      {ignored ? (
        <p role="status" className="mt-4 rounded-md bg-brand-gold-soft p-3 text-sm">
          Some filters were not valid and were left out.
        </p>
      ) : null}
      {log.items.length === 0 ? (
        <p className="mt-6 text-muted">No entries to show.</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-4 py-3">When</th>
                <th scope="col" className="px-4 py-3">Who</th>
                <th scope="col" className="px-4 py-3">What</th>
                <th scope="col" className="hidden px-4 py-3 md:table-cell">About</th>
                <th scope="col" className="hidden px-4 py-3 lg:table-cell">Details</th>
              </tr>
            </thead>
            <tbody>
              {log.items.map((entry) => (
                <tr key={entry.id} className="border-t border-gray-100 align-top">
                  <td className="whitespace-nowrap px-4 py-3">{formatStart(entry.occurred_at)}</td>
                  <td className="px-4 py-3">
                    {actorLabel(entry)}
                    {entry.actor_id ? (
                      <Link href={url({ actor: entry.actor_id })} prefetch={false} title={entry.actor_id} className="block text-xs text-brand-green underline">
                        {shortId(entry.actor_id)}
                      </Link>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    {actionLabel(entry.action)}
                    <span className="block break-all text-xs text-muted">{entry.action}</span>
                  </td>
                  <td className="hidden px-4 py-3 md:table-cell">
                    <span className="text-xs text-muted">{entry.target_type}</span>
                    <Link href={url({ record: entry.target_id })} prefetch={false} className="block break-all text-xs text-brand-green underline">
                      {entry.target_id}
                    </Link>
                  </td>
                  <td className="hidden break-words px-4 py-3 text-xs lg:table-cell">
                    {describeDetail(entry.detail).map((line, index) => (
                      <span key={`${index}-${line}`} className="block">
                        {line}
                      </span>
                    ))}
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
            <Link href={url(filters, Math.min(page - 1, pages))} prefetch={false} className="font-semibold text-brand-green underline">
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={url(filters, page + 1)} prefetch={false} className="font-semibold text-brand-green underline">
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
