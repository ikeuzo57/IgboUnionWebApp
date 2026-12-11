import Link from "next/link";

export default function EventNotFound() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-20 text-center">
      <h1 className="font-serif text-3xl font-bold">We couldn&apos;t find that event</h1>
      <p className="mt-3 text-muted">It may have been removed, or the link may be wrong.</p>
      <Link
        href="/events"
        className="mt-6 inline-block rounded-md bg-brand-green px-6 py-2 text-sm font-semibold text-white hover:bg-brand-green-dark"
      >
        See all events
      </Link>
    </main>
  );
}
