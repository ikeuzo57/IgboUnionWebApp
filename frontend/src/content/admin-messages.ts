// Wording for the Contact Messages pages.
import type { MessageStatus } from "@/api/types";

export const MESSAGE_VIEWS = [
  { value: "new", label: "New" },
  { value: "read", label: "Read" },
  { value: "archived", label: "Archived" },
  { value: "all", label: "All" },
] as const;
export type MessageView = (typeof MESSAGE_VIEWS)[number]["value"];

export function messageViewFrom(value: string | undefined): MessageView {
  return MESSAGE_VIEWS.find((view) => view.value === value)?.value ?? "new";
}

export const MESSAGE_STATUSES: readonly MessageStatus[] = ["new", "read", "archived"];

export const MESSAGE_STATUS_LABELS: Record<MessageStatus, string> = { new: "New", read: "Read", archived: "Archived" };
export const MESSAGE_STATUS_COLOURS: Record<MessageStatus, string> = {
  new: "bg-brand-gold-soft text-brand-gold-dark",
  read: "bg-brand-green-soft text-brand-green-dark",
  archived: "bg-gray-100 text-muted",
};

export const MESSAGE_NOTICES: Record<string, { text: string; good: boolean }> = {
  archived: { text: "Message archived.", good: true },
  new: { text: "Message marked as new.", good: true },
  changed: { text: "Someone else changed this message first. Nothing was changed; check it below.", good: false },
  failed: { text: "That could not be done. Please try again.", good: false },
};
