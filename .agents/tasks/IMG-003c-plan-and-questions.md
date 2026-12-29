# IMG-003c plan and questions: gallery photos from the image library

Status: the owner answered "all recommended" (see OWNER ANSWERS); ready to build. Follows `IMG-003-plan-and-questions.md` (events) and
`IMG-003b-plan-and-questions.md` (sponsor logos), both merged, and reuses their foundation
(`media/publication.py`, the `media-public` bucket, ResponsiveImage, the uploader). Works together with the
kit ticket `IMG-003-media-lifecycle-integration.md` (Blueprint v3.6 section 33, ADR-008,
`docs/architecture/image-management.md`).

## ROLE
Full-stack media/content engineer (fastapi, database, nextjs, testing skills) with a mandatory security
review (publishing copies private photos of people to a public bucket).

## TASK
**Goal:** gallery albums use photos from the Images library, shown sharp in the grid and the viewer, with the
same publish and withdraw behaviour events and sponsors now have.
1. An album page that adds photos from the library: upload several photos at once (each goes into the library
   with its use set to "gallery photo" and is added to the album), or choose photos already in the library.
   Caption, reorder and remove work as today. A photo may be in several albums.
2. **Publishing an album copies its photos' sizes** (not the masters) to the public `media-public` bucket.
   Unpublishing, deleting the album, or removing a photo takes them away unless another published album still
   uses the photo.
3. The public gallery uses ResponsiveImage: the grid loads a small size and trims around the focal point; the
   viewer loads a size that suits the screen and shows the whole photo.
4. Photos already in albums (`gallery-photos` bucket, no purpose) keep working untouched; an album may hold
   both kinds. The old one-at-a-time photo upload is removed.

## WHAT EXISTS NOW
- IMG-003 and IMG-003b foundation: publish copies, lock-ordered record, withdraw, clean-up retry, audit of file
  names, the Picture components, the `media-public` bucket.
- Gallery: `galleries` (draft/published, category, optional event), `gallery_items` (album, photo, caption,
  order; up to 100 photos), `media_assets` rows with a full file and a 480 px thumbnail in `gallery-photos`
  (5 MB uploads, one request per photo through a Server Action, description pre-filled with the album title).
  Publishing needs at least one photo and a description on every photo.
- The image module already makes four sizes for purpose gallery (320, 640, 960 and 1600 px wide), keeps the
  master private, and processes one photo at a time (about 2 to 6 seconds each).

## THE HARD PART
An album of 100 photos has 400 files to copy at publish (each one downloaded from private storage and uploaded
to the public bucket). One web request cannot do that in time (the site gives the API 8 seconds, and the
server's own limits are shorter still). Question 1 is how to handle it.

## SCOPE (proposed)
- No new table: `gallery_items.media_asset_id` already points at photos, and `media_variants.public_key`
  already records public copies. Probably no migration; if publishing in steps needs a state column, it is
  migration 0021 (owner go-ahead before it runs anywhere).
- FastAPI: add-from-library, multi-photo add, publish in steps, withdraw, `is_published` test for albums in
  `media/publication.py`, public `PhotoOut.sizes`, audit, tests.
- Next.js: album page uploader (queue, progress, retry), library chooser, public grid and viewer on
  ResponsiveImage, tests.
- Docs: `PROJECT_STATE.md`, `build_instruction.md`, backlog.

## OUT OF SCOPE
Bulk photo import from a folder or zip (ADM-012b), converting existing albums, board photos, hero image,
adverts, member avatars, Nginx and DigitalOcean setup, any production run.

## QUESTIONS FOR THE OWNER (recommended answer first)

**1. How is a 100-photo album published?**
Recommended: publish in steps. The page shows "Publishing: 40 of 100 photos" and keeps going until every photo is
copied; the album goes live only when all are done, and it can be resumed if the page is closed. Nothing is half
public. The alternatives are one request (fails on big albums) or lowering the limit to about 20 photos per
album.

**2. Which sizes become public?**
Recommended: all four (320, 640, 960 and 1600 px wide), never the master. The grid and the viewer then each load
the size that suits the screen. The alternative is only two sizes, which halves the copying but makes phones
load larger files.

**3. How long may a taken-down photo stay in caches?**
Gallery photos are of people, often children. Today they are cached for one day, so a photo taken down stops
being served within a day. Recommended: keep one day for gallery copies (events and sponsors stay at one year,
as you decided). The alternative is one year, which costs less traffic but leaves a removed photo reachable
longer.

**4. Descriptions.**
Recommended: as you decided for events, a gallery photo needs none of its own to publish; it is described by
its album title ("Photo from <album title>") unless someone writes one. The upload box keeps pre-filling the
album title. The alternative is requiring a description on every photo, as the gallery does today.

**5. Existing albums and photos.**
Recommended: leave them exactly as they are. An album can mix old and new photos. Old photos are never
converted (they are already shrunk to 1600 px), and removing one still deletes its file at once. The
alternative is a one-time conversion of every old photo, which only gives them the new sizes, not new detail.

**6. Can one photo be in several albums?**
Recommended: yes (the gallery already allows it for old photos). A library photo is never deleted just because
an album drops it: it goes back to the library, and clean-up removes it after 30 days if nothing uses it. The
alternative is one album per photo.

**7. What happens when an album is deleted or a photo is removed?**
Recommended: library photos are released (back to the library for 30 days); old-style photos are deleted at
once as now. Deleting stays possible only for draft albums, as now.

**8. Focal point.**
Recommended: use it. The grid tile and the album cover (a 3:2 frame) trim around the focal point you set on
the photo's page, and the viewer always shows the whole photo. The alternative is always centring the crop.

**9. Limits.**
Recommended: keep 100 photos per album; accept JPEG, PNG and WebP up to 12 MB each (the old limit was 5 MB);
upload several at once but send them one after another, with a progress list and a retry for any that fail.

**10. Who can add and publish?**
Recommended: exactly who can edit the gallery today (Secretary and Content Manager, checked in FastAPI);
President, Vice President and other view-all officers stay read-only.

**11. Look and wording.**
Recommended: keep the approved gallery grid, the viewer and the album form as they are; only the pictures
inside get sharper, and the add-photos box shows the library and the upload list. Tell me if you want a
different layout.

## OWNER ANSWERS (all recommended)
1. A 100-photo album is published in steps with visible progress ("40 of 100"); it goes live only when every photo is copied, and it can be resumed.
2. All four sizes (320, 640, 960, 1600 px) become public; the master never does.
3. Gallery copies are cached for one day (events and sponsors stay at one year).
4. A gallery photo needs no description of its own to publish; it falls back to "Photo from <album title>". The upload box keeps pre-filling the album title.
5. Existing albums and photos are left exactly as they are; albums may mix old and new photos; old photos are never converted; removing one still deletes its file at once.
6. One photo may be in several albums; a library photo goes back to the library when dropped (clean-up after 30 days if unused).
7. Deleting a draft album or removing a photo: library photos are released, old-style photos deleted at once.
8. The focal point is used for the grid tile and album cover; the viewer shows the whole photo.
9. Limits: 100 photos per album; JPEG, PNG, WebP up to 12 MB each; several at once, sent one after another with progress and retry.
10. Same people who can edit the gallery can add and publish (Secretary, Content Manager); view-all officers read only.
11. Keep the approved grid, viewer and album form; only the pictures inside get sharper.
