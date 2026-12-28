import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { NoAccess, PortalShell } from "@/components/admin/PortalShell";
import { RoleChangeForm } from "@/components/admin/RoleChangeForm";
import { FIELD } from "@/components/auth/AuthCard";
import { SEARCH_MAX, searchFrom } from "@/content/admin-roles";
import { canOpen } from "@/lib/portal";
import { listPeople, listRoles } from "@/services/admin-roles";
import { portalUser } from "@/services/portal";

export const metadata: Metadata = { title: "Ask for a role change | Igbo Union of Saint Louis" };

const SECTION = "/admin/roles";

export default async function NewRoleChangePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const search = searchFrom((await searchParams).q);
  const me = await portalUser(`${SECTION}/new`);
  if (!canOpen(me.permissions, SECTION) || !me.permissions.includes("roles.manage")) return <NoAccess />;
  const [roles, people] = await Promise.all([listRoles(), listPeople(search)]);
  if (!roles || !people) redirect(`/login?next=${encodeURIComponent(`${SECTION}/new`)}`);
  return (
    <PortalShell permissions={me.permissions} current={SECTION} title="Ask for a change" intro="The change takes effect only after someone else confirms it. A request not decided within 7 days lapses.">
      <p className="mb-4 text-sm">
        <Link href={SECTION} prefetch={false} className="font-semibold text-brand-green underline">
          Back to user roles
        </Link>
      </p>
      <form method="get" role="search" className="mb-4 flex flex-wrap items-end gap-2 text-sm">
        <label className="font-semibold">
          Find a member by name, member number or email
          <input type="search" name="q" defaultValue={search} maxLength={SEARCH_MAX} className={FIELD} />
        </label>
        <button type="submit" className="rounded-md border border-brand-green px-4 py-2 font-semibold text-brand-green hover:bg-brand-green-soft">
          Search
        </button>
      </form>
      {people.items.length === 0 ? <p className="mb-4 text-sm text-muted">No member with a sign-in matches that. Only members who can sign in can be given an office.</p> : <p className="mb-4 text-sm text-muted">{people.total > people.items.length ? `Showing ${people.items.length} of ${people.total} members who can sign in. Search to narrow them down.` : `${people.total} member${people.total === 1 ? "" : "s"} who can sign in.`}</p>}
      <RoleChangeForm key={search} roles={roles} people={people} />
    </PortalShell>
  );
}
