import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { MemberState } from "@/components/admin/MemberState";
import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { FIELD } from "@/components/auth/AuthCard";
import { MARITAL_LABELS, MEMBERS_MAX_PAGE, MEMBER_VIEWS, NOT_GIVEN, SEARCH_MAX, memberViewFrom, searchFrom, type MemberView } from "@/content/admin-members";
import { formatDay } from "@/lib/format";
import { PAGE_SIZE, canOpen, pageFrom } from "@/lib/portal";
import { listMembers } from "@/services/admin-members";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "Members | Igbo Union of Saint Louis" };

const SECTION = "/admin/members";

function url(view: MemberView, search: string, page = 1): string {
  const params = new URLSearchParams({ view });
  if (search) params.set("q", search);
  if (page > 1) params.set("page", String(page));
  return `${SECTION}?${params}`;
}

export default async function AdminMembersPage({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; page?: string }> }) {
  const query = await searchParams;
  const view = memberViewFrom(query.view);
  const search = searchFrom(query.q);
  const page = Math.min(pageFrom(query.page), MEMBERS_MAX_PAGE);
  const me = await portalUser(SECTION);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const members = await listMembers(view, search, page);
  if (!members) redirect(`/login?next=${encodeURIComponent(SECTION)}`);
  const pages = Math.max(1, Math.ceil(members.total / PAGE_SIZE));
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title="Members" intro="People the Union has accepted. A member's record is created when their application is approved.">
      <form method="get" action={SECTION} className="flex flex-wrap items-end gap-3 text-sm">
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
      <nav aria-label="Filter by status" className="mt-4 flex flex-wrap gap-2">
        {MEMBER_VIEWS.map((item) => (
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
      {members.items.length === 0 ? (
        <p className="mt-6 text-muted">No members to show.</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-4 py-3">Member</th>
                <th scope="col" className="hidden px-4 py-3 md:table-cell">Marital status</th>
                <th scope="col" className="hidden px-4 py-3 sm:table-cell">Joined</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {members.items.map((item) => (
                <tr key={item.id} className="border-t border-gray-100">
                  <td className="break-words px-4 py-3">
                    {item.first_name} {item.last_name}
                    <span className="block text-xs text-muted">{item.member_no}</span>
                    <span className="block break-all text-xs text-muted">{item.email}</span>
                  </td>
                  <td className="hidden px-4 py-3 md:table-cell">
                    {item.marital_status ? MARITAL_LABELS[item.marital_status] : <span className="rounded bg-brand-gold-soft px-2 py-0.5 text-xs font-semibold text-brand-gold-dark">{NOT_GIVEN}</span>}
                  </td>
                  <td className="hidden whitespace-nowrap px-4 py-3 sm:table-cell">{formatDay(item.joined_at)}</td>
                  <td className="px-4 py-3">
                    <MemberState status={item.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`${SECTION}/${item.id}`}
                      prefetch={false}
                      aria-label={`Open ${item.first_name} ${item.last_name}`}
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
    </PortalShell>
  );
}
