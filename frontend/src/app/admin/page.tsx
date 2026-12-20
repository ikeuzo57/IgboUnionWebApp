import { redirect } from "next/navigation";

import { NoAccess } from "@/components/admin/PortalShell";
import { visibleSections } from "@/lib/portal";
import { portalUser } from "@/services/portal";

// The portal opens at the first section this person may use. A dashboard comes later.
export default async function AdminPage() {
  const me = await portalUser("/admin");
  const [first] = visibleSections(me.permissions);
  if (!first) return <NoAccess />;
  redirect(first.href);
}
