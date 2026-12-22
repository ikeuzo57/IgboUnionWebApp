import type { MessageCounts, MessageDetail, MessagePage, MessageStatus } from "@/api/types";
import type { MessageView } from "@/content/admin-messages";
import { PAGE_SIZE, UUID_SHAPE } from "@/lib/portal";

import { get, post, postFor } from "./api";
import { accessToken } from "./session";

export async function listMessages(view: MessageView, page: number): Promise<MessagePage | null> {
  const token = await accessToken();
  if (!token) return null;
  const params = new URLSearchParams({ view, limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE) });
  return get<MessagePage>("/admin/messages", params, token);
}

// How many messages are still new. Nothing here is personal, and any failure just means no count.
export async function newMessageCount(): Promise<number | null> {
  try {
    const token = await accessToken();
    if (!token) return null;
    return (await get<MessageCounts>("/admin/messages/counts", undefined, token))?.new ?? null;
  } catch {
    return null;
  }
}

// Opening is a POST because it changes the message: a new one becomes read. 401 means there is
// no session to act with, and no data with any other status means no such message.
export async function openMessage(id: string): Promise<{ status: number; data: MessageDetail | null }> {
  const token = await accessToken();
  if (!token) return { status: 401, data: null };
  if (!UUID_SHAPE.test(id)) return { status: 404, data: null };
  return postFor<MessageDetail>(`/admin/messages/${id}/open`, token, {});
}

export async function changeMessageStatus(id: string, seen: MessageStatus, status: MessageStatus): Promise<number> {
  const token = await accessToken();
  if (!token) return 401;
  if (!UUID_SHAPE.test(id)) return 404;
  return post(`/admin/messages/${id}/status`, token, { seen_status: seen, status });
}
