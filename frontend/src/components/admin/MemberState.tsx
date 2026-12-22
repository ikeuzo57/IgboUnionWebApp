import type { MemberStatus } from "@/api/types";
import { MEMBER_STATUS_COLOURS, MEMBER_STATUS_LABELS } from "@/content/admin-members";

export function MemberState({ status }: { status: MemberStatus }) {
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${MEMBER_STATUS_COLOURS[status]}`}>{MEMBER_STATUS_LABELS[status]}</span>;
}
