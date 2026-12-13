import { ImageIcon } from "@/components/icons";

// A photo, or a stand-in tile when the file is not available (no media address configured, or
// local sample data). The picture is always decorative here: its meaning is carried by the
// surrounding link or button, which has an accessible name.
export function PhotoTile({ src, className = "" }: { src: string | null; className?: string }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element -- files are served from the public bucket as they are
    return <img src={src} alt="" loading="lazy" decoding="async" className={`object-cover ${className}`} />;
  }
  return (
    <div
      aria-hidden="true"
      className={`flex items-center justify-center bg-gradient-to-br from-brand-green to-brand-green-dark text-brand-lime ${className}`}
    >
      <ImageIcon className="h-10 w-10" />
    </div>
  );
}
