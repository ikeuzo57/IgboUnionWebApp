// How a picture will be trimmed on the public site. The shapes follow the frames there: square on
// the events list and event page, and much wider on the Home page (about 389 by 176 pixels on a
// computer). Phones fall in between.
const FRAMES = [
  { label: "Events list and event page", shape: "aspect-square w-40" },
  { label: "Home page", shape: "aspect-[389/176] w-full max-w-sm" },
];

export function PicturePreview({ url, chosen }: { url: string; chosen: boolean }) {
  return (
    <div className="mt-3 flex flex-wrap items-start gap-4">
      {FRAMES.map((frame) => (
        <figure key={frame.label} className={frame.shape.includes("w-full") ? "min-w-0 flex-1 basis-60" : ""}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a local file, or one already sized by the API */}
          <img src={url} alt={`${chosen ? "The chosen" : "The current"} picture as on the ${frame.label}`} className={`${frame.shape} rounded-lg object-cover`} />
          <figcaption className="mt-1 text-xs text-muted">{frame.label}</figcaption>
        </figure>
      ))}
    </div>
  );
}
