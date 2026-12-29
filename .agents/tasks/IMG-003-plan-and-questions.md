# IMG-003 plan and questions: attach, publish and replace pictures

Status: the owner answered "all recommended" (see OWNER ANSWERS); ready to build. Works together with the kit ticket
`IMG-003-media-lifecycle-integration.md` (Blueprint v3.6 section 33, ADR-008,
`docs/architecture/image-management.md`). IMG-001 (backend module) and IMG-002 (Images page, parts)
are merged to `uat` and `main`.

## ROLE
Full-stack media/content engineer (fastapi, database, nextjs, testing skills) with a mandatory
security review (publishing copies private files to a public bucket).

## TASK
**Goal:** the first public pages that use the new pictures, which also fixes the rough small event
pictures. Foundation plus events first; sponsors and gallery follow as their own slices.
1. **Publish and unpublish copies.** Publishing a record (event, sponsor, album) copies the chosen
   ready sizes of its pictures to one public bucket under unique, versioned names. Unpublishing,
   replacing or deleting removes those public copies. The master never leaves the private bucket.
2. **Attach.** A record points at a picture from the library (events: one picture; sponsors: one
   logo; gallery photos: already point at a picture). Deleting a picture that any record uses is
   refused (already true for the Images page; becomes true for every owner).
3. **Replace.** Choosing another picture for a record swaps the pointer in one step, publishes the new
   copies, removes the old public copies, and leaves the old picture unused (cleaned up after 30 days).
4. **Forms.** The event, sponsor and gallery forms get the picture picker (upload new or choose from
   the library, frame previews, too-small warning) and the public pages use ResponsiveImage.
5. **Old pictures keep working.** Today's event pictures, logos and gallery photos stay as they are
   until someone picks a new picture for that record. No automatic reprocessing.

## WHAT EXISTS NOW
- IMG-001: private variants, manifest, delete refused while "in use" (nothing marks use yet).
- IMG-002: Images page, ResponsiveImage, FocalPointPicker, uploader.
- Old fields: `events.image_path`, `sponsors.logo_path` (one 1600 px JPEG each, public buckets);
  `gallery_items.media_asset_id` already exists with a 480 px thumb.
- Drafts exist for events, albums; sponsors have `is_published`.

## SCOPE (proposed)
- Migration 0019: new nullable pointer columns on events and sponsors to a picture, a small table
  recording each public copy (picture, size, public key, published at), and the "in use" check.
- FastAPI: publish/unpublish hooks inside the existing event, sponsor and album publish workflows
  (same transaction where possible; storage copy is retryable and cleaned up if it fails), attach and
  replace endpoints, audit entries, cache headers.
- Next.js: picker in the three admin forms (one owner at a time), ResponsiveImage on the public
  pages for that owner, Playwright screenshots at 375/768/1440/1920 with network checks.
- Docs: `PROJECT_STATE.md`, `build_instruction.md` (how to try it), runbook for removing a published
  picture urgently, backlog notes.

## OUT OF SCOPE
Board photos, hero image, adverts, member avatars (wait for member sign-in), bulk photo import
(ADM-012b), server (Nginx/DigitalOcean) setup, any production run.

## QUESTIONS FOR THE OWNER (recommended answer first)

**1. What goes into IMG-003 itself?**
Recommended: the shared publish/attach/replace foundation plus **events** (this is the blur fix you
noticed). Sponsors and gallery then follow as IMG-003b and IMG-003c, each with your go-ahead. The
alternative is all three at once, which is one big review and one big migration.

**2. One public bucket?**
Recommended: one new public bucket named `media-public` (you create it in UAT, and later in
production, like `media-staging`). Files get random names that include a version, so a replaced
picture has a new address. The alternative is keeping three public buckets (events, sponsors, gallery).

**3. Which sizes become public?**
Recommended: every size of the picture's purpose except the master. The master stays private so
nobody can download your largest original. The alternative is publishing only the sizes the page
uses, which saves storage but means a replace has to re-copy if a frame changes.

**4. When do pictures become public?**
Recommended: automatically with the record. Publishing an event publishes its picture; unpublishing
or cancelling removes the public copies. No separate "publish picture" button. The alternative is a
per-picture publish switch, more control but easy to forget.

**5. What happens to today's pictures?**
Recommended: they stay on the old uploader's files and keep displaying; the first time an officer
picks a new picture for that record, the new system takes over for it. Nothing is converted
automatically, because the old files are already shrunk to 1600 px JPEG, so converting them would
not make them sharper. The alternative is a one-time conversion of every old picture, which only
gives it the new frame sizes, not new detail.

**6. Can one picture be used by several records?**
Recommended: yes (for example the same group photo on an event and a gallery album). Deleting is
refused while any record uses it. The alternative is one picture per record, simpler but you would
upload the same photo twice.

**7. Description (alt text) before publishing?**
Recommended: required for events and sponsor logos (the record cannot be published until the
picture has a description or is marked decorative). Gallery photos may publish without their own
description and use the album title as the fallback, so a 100-photo album is not blocked. The
alternative is requiring a description on every photo.

**8. If a picture is removed, can it linger?**
Cloudflare may keep a copy for its cache lifetime, and anyone who already saved it keeps it.
Recommended: accept that, use unique names with long cache lifetimes, and write a runbook step for an
urgent manual Cloudflare purge. The alternative is short cache lifetimes, which cost more server
traffic on every visit.

**9. Who can attach and publish?**
Recommended: exactly the people who can already edit the record (events, sponsors, gallery:
Secretary and Content Manager), checked in FastAPI, with the same sign-in strength. No new role
rules. President, Vice President and other view-all officers stay read-only.

**10. UAT evidence the ticket asks for (visual checks, load, storage and egress, backup and restore).**
Recommended: build everything and run the visual and load checks on your machine now, and record
the UAT and backup/restore evidence as still to do until the server setup, which is on hold.
Migration 0019 on UAT only runs when you give the go-ahead. The alternative is waiting for the
server before starting IMG-003.

**11. Look and wording.**
Recommended: keep the approved prototype's pages and frames exactly (events square list frame, the
wide Home frame); only the picture inside improves. Tell me if you want any frame changed.

## OWNER ANSWERS (all recommended)
1. IMG-003 = shared publish/attach/replace foundation plus events; sponsors (IMG-003b) and gallery (IMG-003c) follow, each with the owner's go-ahead.
2. One new public bucket `media-public` (owner creates it in UAT, later production); unique versioned names.
3. Publish every size of the purpose except the master (master stays private).
4. Pictures go public automatically with the record; no separate picture switch.
5. Today's pictures keep working on the old files until a new picture is picked; no automatic conversion.
6. One picture may be used by several records; delete refused while any record uses it.
7. Description (or decorative) required before publishing events and sponsor logos; gallery photos fall back to the album title.
8. Accept that removed pictures may linger in Cloudflare cache; runbook step for urgent manual purge.
9. Same people who can edit the record can attach and publish (Secretary, Content Manager); view-all officers read only.
10. Build and check visuals/load locally; UAT, backup and restore evidence waits for the server setup; migration 0019 on UAT only with the owner's go-ahead.
11. Keep the approved prototype's frames; only the picture inside improves.
