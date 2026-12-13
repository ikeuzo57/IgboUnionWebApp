// Title band shared by the inner public pages. The prototype uses a different photo behind
// each; until those are supplied it is a plain band in the logo's dark green.
export function PageBanner({ title, strapline }: { title: string; strapline: string }) {
  return (
    <section className="bg-gradient-to-r from-brand-green-dark to-brand-green text-white">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:py-16">
        <h1 className="font-serif text-4xl font-bold sm:text-5xl">{title}</h1>
        <p className="mt-4 max-w-xl text-lg text-white/90">{strapline}</p>
      </div>
    </section>
  );
}
