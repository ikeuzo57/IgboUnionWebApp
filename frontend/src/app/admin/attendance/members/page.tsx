import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { FIELD } from "@/components/auth/AuthCard";
import { SEARCH_MAX, belowFrom, searchFrom, yearFrom } from "@/content/admin-attendance";
import { PAGE_SIZE, canOpen, pageFrom } from "@/lib/portal";
import { listMemberCounts } from "@/services/admin-attendance";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "Attendance by member | Igbo Union of Saint Louis" };

const SECTION = "/admin/attendance";
const HERE = `${SECTION}/members`;
const MAX_PAGE = 500;

function url(year: number | null, search: string, below: number | null, page = 1): string {
  const params = new URLSearchParams();
  if (year !== null) params.set("year", String(year));
  if (search) params.set("q", search);
  if (below !== null) params.set("below", String(below));
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${HERE}?${query}` : HERE;
}

type Query = { year?: string; q?: string; below?: string; page?: string };

export default async function AdminAttendanceMembersPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const year = yearFrom(query.year);
  const search = searchFrom(query.q);
  const below = belowFrom(query.below);
  const page = Math.min(pageFrom(query.page), MAX_PAGE);
  const me = await portalUser(HERE);
  if (!canOpen(me.permissions, SECTION)) return <NoAccess />;
  const members = await listMemberCounts(year, search, below, page);
  if (!members) redirect(`/login?next=${encodeURIComponent(HERE)}`);
  const pages = Math.max(1, Math.ceil(members.total / PAGE_SIZE));
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title={`Attendance by member, ${members.year}`} intro={`Meetings attended out of ${members.per_year} a year (February to November), with the excused and absent counts.`}>
      <p className="text-sm">
        <Link href={`${SECTION}?year=${members.year}`} prefetch={false} className="font-semibold text-brand-green underline">
          Back to the meetings
        </Link>
      </p>
      <form method="get" action={HERE} className="mt-4 flex flex-wrap items-end gap-3 text-sm">
        <input type="hidden" name="year" value={members.year} />
        <label className="block min-w-60 flex-1 font-semibold">
          Search by name or member number
          <input name="q" type="search" maxLength={SEARCH_MAX} defaultValue={search} className={FIELD} />
        </label>
        <label className="block w-44 font-semibold">
          Attended fewer than
          <input name="below" type="number" min={0} max={100} defaultValue={below ?? ""} className={FIELD} />
        </label>
        <button type="submit" className="rounded-md bg-brand-green px-4 py-2 font-semibold text-white hover:bg-brand-green-dark">
          Search
        </button>
        {search || below !== null ? (
          <Link href={url(members.year, "", null)} prefetch={false} className="py-2 font-semibold text-brand-green underline">
            Clear
          </Link>
        ) : null}
      </form>
      {members.items.length === 0 ? (
        <p className="mt-6 text-muted">No members to show.</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-4 py-3">Member</th>
                <th scope="col" className="px-4 py-3">Attended</th>
                <th scope="col" className="px-4 py-3">Excused</th>
                <th scope="col" className="px-4 py-3">Absent</th>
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
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-semibold">
                    {item.present}/{members.per_year}
                  </td>
                  <td className="px-4 py-3">{item.excused}</td>
                  <td className="px-4 py-3">{item.absent}</td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`${HERE}/${item.id}?year=${members.year}`}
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
            <Link href={url(members.year, search, below, Math.min(page - 1, pages))} prefetch={false} className="font-semibold text-brand-green underline">
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={url(members.year, search, below, page + 1)} prefetch={false} className="font-semibold text-brand-green underline">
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
