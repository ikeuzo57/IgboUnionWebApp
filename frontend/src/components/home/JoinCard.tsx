import { ArrowRightIcon, UsersIcon } from "@/components/icons";

export function JoinCard() {
  return (
    <section
      aria-label="Join the Union"
      className="flex items-center gap-5 rounded-xl bg-brand-green-dark p-6 text-white shadow-lg lg:-mt-16 relative z-10"
    >
      <UsersIcon className="hidden h-16 w-16 shrink-0 text-brand-lime sm:block" />
      <div>
        <p className="font-medium">Join a vibrant community that celebrates culture, service and progress.</p>
        {/* Active when the membership application is built. */}
        <span className="mt-4 inline-flex items-center gap-2 rounded-md bg-white px-5 py-2 text-sm font-semibold text-brand-green">
          Join Us Today <ArrowRightIcon className="h-4 w-4" />
        </span>
      </div>
    </section>
  );
}
