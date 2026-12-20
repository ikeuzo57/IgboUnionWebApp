import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { formatDay } from "@/lib/format";
import { PAGE_SIZE, VIEWS, canOpen, pageFrom, viewFrom, type View } from "@/lib/portal";
import { listApplications } from "@/services/applications";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "Membership Applications | Igbo Union of Saint Louis" };

const listUrl = (view: View, page = 1) => `/admin/applications?view=${view}${page > 1 ? `&page=${page}` : ""}`;

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ view?: string; page?: string }> }) {
  const query = await searchParams;
  const view = viewFrom(query.view);
  const page = pageFrom(query.page);
  const me = await portalUser("/admin/applications");
  if (!canOpen(me.permissions, "/admin/applications")) return <NoAccess />;
  const applications = await listApplications(view, page);
  if (!applications) redirect("/login?next=%2Fadmin%2Fapplications");
  const pages = Math.max(1, Math.ceil(applications.total / PAGE_SIZE));
  return (
    <PortalShell permissions={me.permissions} current="/admin/applications" title="Membership Applications" intro="Review requests to join the Union.">
      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        {VIEWS.map((item) => (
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
      {applications.items.length === 0 ? (
        <p className="mt-6 text-muted">No applications to show.</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-4 py-3">Name</th>
                <th scope="col" className="hidden px-4 py-3 lg:table-cell">Email</th>
                <th scope="col" className="hidden px-4 py-3 sm:table-cell">Submitted</th>
                <th scope="col" className="px-4 py-3">Status</th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {applications.items.map((item) => (
                <tr key={item.id} className="border-t border-gray-100">
                  <td className="break-words px-4 py-3">
                    {item.first_name} {item.last_name}
                  </td>
                  <td className="hidden break-all px-4 py-3 lg:table-cell">{item.email}</td>
                  <td className="hidden whitespace-nowrap px-4 py-3 sm:table-cell">{formatDay(item.created_at)}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={item.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/admin/applications/${item.id}`}
                      prefetch={false}
                      aria-label={`Review ${item.first_name} ${item.last_name}`}
                      className="rounded-md border border-brand-green px-3 py-1 font-semibold text-brand-green hover:bg-brand-green-soft"
                    >
                      Review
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
