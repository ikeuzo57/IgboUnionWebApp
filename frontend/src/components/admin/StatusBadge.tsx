import type { ApplicationStatus } from "@/api/types";
import { STATUS_COLOURS, STATUS_LABELS } from "@/content/admin";

export function StatusBadge({ status }: { status: ApplicationStatus }) {
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${STATUS_COLOURS[status]}`}>{STATUS_LABELS[status]}</span>;
}
