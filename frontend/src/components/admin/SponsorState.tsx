import type { AdminSponsor } from "@/api/types";

// What visitors see today: shown, hidden by an officer, or published but outside its dates.
export function SponsorState({ sponsor }: { sponsor: Pick<AdminSponsor, "showing" | "is_published"> }) {
  const [label, colour] = sponsor.showing
    ? ["Showing", "bg-brand-green-soft text-brand-green-dark"]
    : sponsor.is_published
      ? ["Outside its dates", "bg-brand-gold-soft text-brand-gold-dark"]
      : ["Hidden", "bg-gray-100 text-muted"];
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${colour}`}>{label}</span>;
}
