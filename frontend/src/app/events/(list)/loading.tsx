// Only the list streams a skeleton. An event page must decide its status code (200 or 404)
// before any content is sent, so it has no loading screen.
export default function Loading() {
  return (
    <main aria-busy="true" aria-live="polite">
      <div className="h-48 bg-brand-green-dark" />
      <div className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-6">
        <p className="sr-only">Loading events</p>
        {[0, 1, 2].map((n) => (
          <div key={n} className="flex animate-pulse flex-col gap-5 sm:flex-row">
            <div className="h-44 w-full rounded-2xl bg-gray-200 sm:w-44" />
            <div className="flex-1 space-y-3">
              <div className="h-5 w-2/3 rounded bg-gray-200" />
              <div className="h-4 w-1/2 rounded bg-gray-200" />
              <div className="h-4 w-full rounded bg-gray-200" />
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
