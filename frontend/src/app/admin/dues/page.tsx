import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { GenerateDuesForm } from "@/components/admin/GenerateDuesForm";
import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { FIELD } from "@/components/auth/AuthCard";
import { DUES_MAX_PAGE, DUES_VIEWS, SEARCH_MAX, duesViewFrom, searchFrom, type DuesView } from "@/content/admin-dues";
import { formatCents, todayInStLouis } from "@/lib/money";
import { PAGE_SIZE, canOpen, pageFrom } from "@/lib/portal";
import { listDues } from "@/services/admin-dues";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "Dues | Igbo Union of Saint Louis" };

const SECTION = "/admin/dues";

function url(view: DuesView, search: string, page = 1): string {
  const params = new URLSearchParams({ view });
  if (search) params.set("q", search);
  if (page > 1) params.set("page", String(page));
  return `${SECTION}?${params}`;
}

const money = (cents: number) => (cents === 0 ? "—" : formatCents(cents));

export default async function AdminDuesPage({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; page?: string }> }) {
  const query = await searchParams;
  const view = duesViewFrom(query.view);
  const search = searchFrom(query.q);
  const page = Math.min(pageFrom(query.page), DUES_MAX_PAGE);
  const me = await portalUser(SECTION);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const dues = await listDues(search, view === "owing", page);
  if (!dues) redirect(`/login?next=${encodeURIComponent(SECTION)}`);
  const pages = Math.max(1, Math.ceil(dues.total / PAGE_SIZE));
  const manage = me.permissions.includes("dues.manage");
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title="Dues" intro="What each member owes and has paid: Registration, the Superfund and dues. What is unpaid carries forward.">
      <p className="text-sm">
        <Link href={`${SECTION}/approvals`} prefetch={false} className="font-semibold text-brand-green underline">
          Payments waiting for a second officer
        </Link>
      </p>
      <form method="get" action={SECTION} className="mt-4 flex flex-wrap items-end gap-3 text-sm">
        <input type="hidden" name="view" value={view} />
        <label className="block min-w-60 flex-1 font-semibold">
          Search by name, email or member number
          <input name="q" type="search" maxLength={SEARCH_MAX} defaultValue={search} className={FIELD} />
        </label>
        <button type="submit" className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark">
          Search
        </button>
        {search ? (
          <Link href={url(view, "")} prefetch={false} className="py-2 font-semibold text-brand-green underline">
            Clear search
          </Link>
        ) : null}
      </form>
      <nav aria-label="Filter" className="mt-4 flex flex-wrap gap-2">
        {DUES_VIEWS.map((item) => (
          <Link
            key={item.value}
            href={url(item.value, search)}
            prefetch={false}
            aria-current={item.value === view ? "true" : undefined}
            className={`rounded-full border px-4 py-1 text-sm font-semibold ${item.value === view ? "border-brand-green bg-brand-green text-white" : "border-gray-300 text-muted"}`}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      {dues.items.length === 0 ? (
        <p className="mt-6 text-muted">No members to show.</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-4 py-3">Member</th>
                <th scope="col" className="hidden px-4 py-3 text-right md:table-cell">Registration owed</th>
                <th scope="col" className="hidden px-4 py-3 text-right md:table-cell">Superfund owed</th>
                <th scope="col" className="hidden px-4 py-3 text-right sm:table-cell">Dues owed</th>
                <th scope="col" className="px-4 py-3 text-right">Total owed</th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {dues.items.map((item) => (
                <tr key={item.id} className="border-t border-gray-100">
                  <td className="break-words px-4 py-3">
                    {item.first_name} {item.last_name}
                    <span className="block text-xs text-muted">{item.member_no}</span>
                    {item.status === "inactive" ? <span className="text-xs text-muted">Inactive</span> : null}
                  </td>
                  <td className="hidden whitespace-nowrap px-4 py-3 text-right md:table-cell">{money(item.registration_balance_cents)}</td>
                  <td className="hidden whitespace-nowrap px-4 py-3 text-right md:table-cell">{money(item.superfund_balance_cents)}</td>
                  <td className="hidden whitespace-nowrap px-4 py-3 text-right sm:table-cell">{money(item.dues_balance_cents)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                    {formatCents(item.total_balance_cents)}
                    {item.credit_cents > 0 ? <span className="block text-xs font-normal text-muted">{formatCents(item.credit_cents)} dues paid ahead</span> : null}
                    {item.pending_cents > 0 ? <span className="block text-xs font-normal text-muted">{formatCents(item.pending_cents)} waiting</span> : null}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`${SECTION}/${item.id}`}
                      prefetch={false}
                      aria-label={`Open the dues of ${item.first_name} ${item.last_name}`}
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
            <Link href={url(view, search, Math.min(page - 1, pages))} prefetch={false} className="font-semibold text-brand-green underline">
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={url(view, search, page + 1)} prefetch={false} className="font-semibold text-brand-green underline">
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
      {manage ? (
        <div className="mt-8">
          <GenerateDuesForm year={Number(todayInStLouis().slice(0, 4))} />
        </div>
      ) : null}
    </PortalShell>
  );
}
