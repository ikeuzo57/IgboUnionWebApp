import type { AuditActions, AuditPage } from "@/api/types";
import { AUDIT_PAGE_SIZE, type AuditFilters } from "@/content/admin-audit";

import { get } from "./api";
import { accessToken } from "./session";

export async function listAudit(filters: AuditFilters, page: number): Promise<AuditPage | null> {
  const token = await accessToken();
  if (!token) return null;
  const params = new URLSearchParams({ limit: String(AUDIT_PAGE_SIZE), offset: String((page - 1) * AUDIT_PAGE_SIZE) });
  if (filters.action) params.set("action", filters.action);
  if (filters.actor) params.set("actor_id", filters.actor);
  if (filters.record) params.set("target_id", filters.record);
  if (filters.from) params.set("date_from", filters.from);
  if (filters.to) params.set("date_to", filters.to);
  return get<AuditPage>("/admin/audit", params, token);
}

export async function listAuditActions(): Promise<string[]> {
  const token = await accessToken();
  if (!token) return [];
  return (await get<AuditActions>("/admin/audit/actions", undefined, token))?.actions ?? [];
}
