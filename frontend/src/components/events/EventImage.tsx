import { LeafIcon } from "@/components/icons";
import { mediaUrl } from "@/lib/media";

function EventImagePlaceholder() {
  // Shown for an event with no picture.
  return (
    <div
      aria-hidden="true"
      className="flex h-48 w-full items-center justify-center rounded-2xl bg-gradient-to-br from-brand-green to-brand-green-dark text-brand-lime sm:h-44 sm:w-44 lg:h-52 lg:w-52"
    >
      <LeafIcon className="h-12 w-12" />
    </div>
  );
}

// The event's picture at the size of the placeholder it replaces. Server components only: the
// address is built from a setting the browser does not have.
export function EventImage({ path, title }: { path: string | null; title: string }) {
  const url = path ? mediaUrl(path) : null;
  if (!url) return <EventImagePlaceholder />;
  // eslint-disable-next-line @next/next/no-img-element -- served by Storage, already sized by the API
  return <img src={url} alt={title} className="h-48 w-full rounded-2xl object-cover sm:h-44 sm:w-44 lg:h-52 lg:w-52" />;
}
