"use client";

// Shown when the gallery service cannot be reached. Details stay in the server log.
export default function GalleryError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-20 text-center" role="alert">
      <h1 className="font-serif text-3xl font-bold">We couldn&apos;t load the gallery right now</h1>
      <p className="mt-3 text-muted">Please try again in a moment.</p>
      <button
        type="button"
        onClick={reset}
        className="mt-6 rounded-md bg-brand-green px-6 py-2 text-sm font-semibold text-white hover:bg-brand-green-dark"
      >
        Try again
      </button>
    </main>
  );
}
