# IMG-003b plan and questions: sponsor logos from the image library

Status: the owner answered "all recommended" (see OWNER ANSWERS); ready to build. Follows `IMG-003-plan-and-questions.md` (events, merged)
and reuses its foundation. Works together with the kit ticket `IMG-003-media-lifecycle-integration.md`
(Blueprint v3.6 section 33, ADR-008, `docs/architecture/image-management.md`).

## ROLE
Full-stack media/content engineer (fastapi, database, nextjs, testing skills) with a mandatory
security review (publishing copies private files to a public bucket).

## TASK
**Goal:** featured businesses and sponsors use logos from the Images library, shown sharp on the Home
page, with the same publish and withdraw behaviour events now have.
1. A sponsor points at a logo from the library (one logo per sponsor, the same logo may be used by
   several). Deleting a logo a sponsor uses is refused.
2. **Publish copies, unpublish removes.** Publishing a sponsor (the existing Publish / Unpublish
   buttons) copies the logo's sizes, not the master, to the public `media-public` bucket; unpublishing,
   replacing, removing or deleting the sponsor takes the copies away unless another published record
   still uses the logo.
3. The sponsor page gets the same **Picture** section the event page has (upload a new logo, choose one
   from the library, remove). A new sponsor gets its logo after the first save.
4. The Home carousel uses ResponsiveImage so each logo loads a size that suits its small frame, and is
   never cropped.
5. Old logos (`sponsors.logo_path`, from the old uploader) keep working until a new logo is chosen.
   The old sponsor logo upload route is removed.

## WHAT EXISTS NOW
- IMG-003 foundation: `media/publication.py` (copy, record under a lock, withdraw, clean-up retry,
  audit of file names), the Picture section components, ResponsiveImage, `media-public` bucket.
- Sponsors: `sponsors.logo_path` (one file, public `sponsor-logos` bucket), publish/unpublish with
  optional first and last day shown, `Sponsor` public API with `logo_path`, Home carousel showing the
  logo in a 96 px tall white card with `object-contain`, a lettered circle when there is no logo.
- The image module already accepts purpose `sponsor` (sizes 320, 640, 960, 1200 px wide) and keeps
  transparency in PNG and WebP logos.

## SCOPE (proposed)
- Migration 0020: `sponsors.image_asset_id`-style pointer (named `logo_asset_id`) with index and
  foreign key, no cascade.
- FastAPI: attach/replace/remove endpoints, publish/unpublish hooks, `is_published` test for sponsors
  in `media/publication.py`, public `SponsorOut.logo`, audit, tests.
- Next.js: Picture section on the sponsor page, `SponsorCarousel` using ResponsiveImage with a "contain"
  fit, tests.
- Docs: `PROJECT_STATE.md`, `build_instruction.md`, backlog.

## OUT OF SCOPE
Gallery (IMG-003c), board photos, hero image, adverts, member avatars, a sponsor enquiry page,
Nginx/DigitalOcean setup, any production run.

## QUESTIONS FOR THE OWNER (recommended answer first)

**1. Are logos ever cropped?**
Recommended: never. A logo is shown whole, centred in its card ("contain"), so there is no focal point
for logos. The alternative is cropping to the frame like event photos, which can cut off part of a name.

**2. Which public copies exist while a sponsor is set to published?**
Recommended: copies exist whenever the sponsor is **published**, whether or not today is inside its
first and last day shown. The Home page still lists it only inside those days. The alternative is
copying and removing as the dates pass, which needs a daily job.

**3. Do logos need a description before publishing?**
Recommended: no. The page uses "<sponsor name> logo" when there is no description, so a sponsor is never
blocked. (Events differ because a photo has no name to fall back on.) The alternative is requiring a
description like events.

**4. What if a business sends an SVG logo?**
SVG files can carry hidden scripts, so the image module refuses them. Recommended: keep refusing SVG;
ask the business for a PNG (transparent background is kept) or save the SVG as PNG. The alternative is
building a safe SVG converter, which is a separate task.

**5. How sharp must a logo be?**
Logos show at most about 224 pixels wide. Recommended: tell officers "640 pixels wide or more" for
logos (the library currently says 1200, which is for banners) and warn only below that. The alternative
is keeping 1200, which would warn on perfectly good logos.

**6. Can one logo be used by several sponsors?**
Recommended: yes, as with events, and it cannot be deleted while any sponsor uses it.

**7. Existing logos.**
Recommended: they keep showing from the old file until someone picks a new logo for that sponsor;
nothing is converted automatically (the old files are already shrunk), and replacing one deletes its old
file. The alternative is a one-time conversion of every old logo.

**8. Permission note.**
Recommended: show a plain reminder next to the logo picker, "Only use a logo you have permission to
show", the same style as the photo reminder for events, with no signed consent record. The alternative is
recording that the business agreed, which is a bigger workflow.

**9. Who can attach and publish?**
Recommended: exactly who can edit sponsors today (Secretary and Content Manager, checked in FastAPI);
President, Vice President and other view-all officers stay read-only.

**10. Look and wording.**
Recommended: keep the approved Home carousel (the white 96 px card, the name and tagline); only the logo
inside gets sharper. Tell me if you want a different card size.

## OWNER ANSWERS (all recommended)
1. Logos are never cropped: shown whole, centred in their card (contain); no focal point for logos.
2. Public copies exist whenever the sponsor is published, regardless of its first/last day shown (Home still lists it only inside those days).
3. No description required before publishing; the page falls back to "<sponsor name> logo".
4. SVG logos stay refused; ask the business for a PNG (transparency kept).
5. Logos: say "640 pixels wide or more" and warn only below that.
6. One logo may be used by several sponsors; it cannot be deleted while any sponsor uses it.
7. Existing logos keep showing from the old file until a new one is picked; no automatic conversion; replacing deletes the old file.
8. A plain reminder next to the logo picker ("Only use a logo you have permission to show"); no signed consent record.
9. Same people who can edit sponsors can attach and publish (Secretary, Content Manager); view-all officers read only.
10. Keep the approved Home carousel card; only the logo inside gets sharper.
