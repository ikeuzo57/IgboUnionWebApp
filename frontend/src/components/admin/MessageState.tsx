import type { MessageStatus } from "@/api/types";
import { MESSAGE_STATUS_COLOURS, MESSAGE_STATUS_LABELS } from "@/content/admin-messages";

export function MessageState({ status }: { status: MessageStatus }) {
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${MESSAGE_STATUS_COLOURS[status]}`}>{MESSAGE_STATUS_LABELS[status]}</span>;
}
