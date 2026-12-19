// The centred card the sign-in pages share.
export const FIELD =
  "mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-brand-green focus:outline-none focus:ring-2 focus:ring-brand-green/30";
export const PRIMARY_BUTTON =
  "w-full rounded-lg bg-brand-green px-6 py-3 font-semibold text-white hover:bg-brand-green-dark disabled:opacity-60";

export function AuthCard({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-md px-4 py-12 sm:py-16">
      <h1 className="font-serif text-3xl font-bold text-brand-green">{title}</h1>
      {intro ? <p className="mt-3 text-muted">{intro}</p> : null}
      <div className="mt-6 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">{children}</div>
    </main>
  );
}
