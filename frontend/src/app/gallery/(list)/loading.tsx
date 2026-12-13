// Only the list streams a skeleton. An album page must decide its status code (200 or 404)
// before any content is sent, so it has no loading screen.
export default function Loading() {
  return (
    <main aria-busy="true" aria-live="polite">
      <div className="h-40 bg-brand-green-dark" />
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <p className="sr-only">Loading gallery</p>
        <div className="grid animate-pulse gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
            <div key={n} className="aspect-[4/3] rounded-xl bg-gray-200" />
          ))}
        </div>
      </div>
    </main>
  );
}
