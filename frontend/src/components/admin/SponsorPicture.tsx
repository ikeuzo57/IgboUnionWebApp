import Link from "next/link";

import type { AdminSponsorDetail, MediaImage } from "@/api/types";
import { chooseLogo, removeLogo } from "@/app/admin/sponsors/actions";
import { SponsorPictureUploader } from "@/components/admin/SponsorPictureUploader";
import { previewSizes } from "@/components/media/ImageTile";
import { ResponsiveImage } from "@/components/media/ResponsiveImage";
import { LOGO_CONSENT, LOGO_NOTE, LOGO_TIP, OLD_LOGO_NOTE } from "@/content/admin-sponsors";
import { isTooSmall } from "@/content/media-slots";

const BUTTON = "rounded-md border px-3 py-1.5 text-sm font-semibold";
// The card on the Home page: a logo is shown whole inside it, never cropped.
const CARD = "mt-1 h-24 w-56 rounded-lg border border-gray-200 bg-white p-2";

function Card({ image, label }: { image: MediaImage; label: string }) {
  return (
    <div className={CARD}>
      <ResponsiveImage fill fit="contain" sizes={previewSizes(image)} alt={label} decorative={image.decorative} displayWidths="224px" />
    </div>
  );
}

type Props = { sponsor: AdminSponsorDetail; legacyUrl: string | null; library: MediaImage[] };

// The sponsor's logo, kept apart from the text form: a logo changes at once, and a change to it
// never depends on whether the text could be saved. A reader who cannot edit only looks.
export function SponsorPicture({ sponsor, legacyUrl, library }: Props) {
  const { picture } = sponsor;
  const hidden = (
    <>
      <input type="hidden" name="id" value={sponsor.id} />
      <input type="hidden" name="version" value={sponsor.version} />
    </>
  );
  const others = library.filter((image) => image.id !== picture?.id);
  return (
    <section aria-labelledby="sponsor-logo" className="mt-6 rounded-xl border border-gray-200 bg-white p-6 text-sm shadow-sm">
      <h2 id="sponsor-logo" className="font-bold">
        Logo
      </h2>
      {picture ? (
        <>
          <p className="mt-2 text-xs text-muted">As on the Home page (shown whole, never cropped)</p>
          <Card image={picture} label={picture.alt_text ?? `${sponsor.name} logo`} />
          {isTooSmall("sponsor", picture.width) ? (
            <p role="status" className="mt-2 text-xs text-muted">
              This logo is small, so it may look soft. 640 pixels wide or more is best.
            </p>
          ) : null}
          <p className="mt-3">
            <Link href={`/admin/images/${picture.id}`} prefetch={false} className="font-semibold text-brand-green underline">
              Add or change its description
            </Link>
          </p>
        </>
      ) : legacyUrl ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- one file already sized by the API */}
          <img src={legacyUrl} alt="The current logo as on the Home page" className="mt-2 h-24 w-56 rounded-lg border border-gray-200 bg-white object-contain p-2" />
          <p className="mt-2 text-xs text-muted">{OLD_LOGO_NOTE}</p>
        </>
      ) : (
        <p className="mt-2 text-muted">No logo yet.</p>
      )}
      {sponsor.can_manage ? (
        <>
          <p className="mt-3 text-xs text-muted">{LOGO_NOTE}</p>
          {picture || legacyUrl ? (
            <form action={removeLogo} className="mt-3">
              {hidden}
              <button type="submit" className={`${BUTTON} border-brand-red text-brand-red hover:bg-brand-red-soft`}>
                Remove logo
              </button>
            </form>
          ) : null}
          {others.length > 0 ? (
            <div className="mt-5">
              <h3 className="font-semibold">Use one from the library</h3>
              <ul className="mt-2 grid gap-3 sm:grid-cols-3">
                {others.map((image) => (
                  <li key={image.id} className="rounded-lg border border-gray-200 p-2">
                    <div className="h-20 rounded bg-white">
                      <ResponsiveImage fill fit="contain" sizes={previewSizes(image)} alt={image.alt_text ?? "A library logo"} decorative={image.decorative} displayWidths="200px" />
                    </div>
                    <form action={chooseLogo} className="mt-2">
                      {hidden}
                      <input type="hidden" name="asset" value={image.id} />
                      <button type="submit" className={`${BUTTON} border-brand-green text-brand-green hover:bg-brand-green-soft`}>
                        Use this logo
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="mt-5">
            <SponsorPictureUploader id={sponsor.id} version={sponsor.version} />
          </div>
          <p className="mt-2 text-xs text-muted">
            {LOGO_CONSENT} {LOGO_TIP}
          </p>
        </>
      ) : null}
    </section>
  );
}
