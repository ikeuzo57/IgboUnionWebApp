"use server";

import { redirect } from "next/navigation";

import type { MessageStatus } from "@/api/types";
import { MESSAGE_STATUSES } from "@/content/admin-messages";
import { UUID_SHAPE } from "@/lib/portal";
import { changeMessageStatus } from "@/services/admin-messages";

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const asStatus = (value: string): MessageStatus | null => MESSAGE_STATUSES.find((status) => status === value) ?? null;

// Archives a message or marks it new again. Afterwards the list is shown: opening the message
// page would mark it read again.
export async function setMessageStatus(form: FormData): Promise<void> {
  const id = text(form, "id");
  const seen = asStatus(text(form, "seen_status"));
  const status = asStatus(text(form, "status"));
  if (!UUID_SHAPE.test(id) || !seen || !status) redirect("/admin/messages");
  const code = await changeMessageStatus(id, seen, status).catch(() => 503);
  if (code === 401) redirect(`/login?next=${encodeURIComponent("/admin/messages")}`);
  if (code !== 200) redirect(`/admin/messages?notice=${code === 409 ? "changed" : "failed"}`);
  redirect(`/admin/messages?view=${status === "archived" ? "read" : "new"}&notice=${status === "archived" ? "archived" : "new"}`);
}
