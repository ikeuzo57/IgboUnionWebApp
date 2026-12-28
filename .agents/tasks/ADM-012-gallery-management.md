# ADM-012 — Gallery management: albums and photos

Status: questions answered 2026-12-26 (thumbnails now; Secretary and Content Manager write; 100 photos and 5 MB; draft albums deletable; optional event link; bulk import as a follow-up task). built; browser suite and the owner's check with the real bucket pending.

## ROLE
Full-stack implementation agent (database, fastapi, nextjs, testing and security-review skills).
Security review is mandatory: file uploads reuse the privileged Supabase key, and published photos
are public.

## TASK
**User story:** As a Secretary or Content Manager, I can create a photo album, add photos with a
description for each, put them in order, and publish the album, so that visitors can browse it on
the public Gallery.

**Goal:** the Admin Portal pages and API to create, fill, order, publish, unpublish and remove
albums and their photos. The public Gallery (PUB-004) already reads published albums; it does not
change.

## CONTEXT
- **Already built (PUB-004):** the tables `media_assets`, `galleries` (title, category, optional
  event, draft or published, published date) and `gallery_items` (photo, caption, order); the
  public pages and the keyboard-accessible viewer. Today only the local sample albums exist, with
  generated placeholder tiles. This task is the "uploads" PUB-004 left for a later admin task.
- **Reuse (ADM-006b, PUB-008b):** `app/images.py` (type judged from contents, location data
  removed, large pictures shrunk to 1600 px), `app/storage.py` (stores in Supabase Storage with the
  secret key held by FastAPI only), `frontend/src/lib/media.ts`, the picture field and preview from
  the event and sponsor forms, and the Nginx and Server Action size limits for upload pages.
- **Blueprint v3.5:** sections 13, 17 and 30.6; the admin navigation lists "Gallery Management";
  "every public image should support alt text".
- **ADR-013:** `content.manage` belongs to the Secretary and Content Manager; the President and Vice
  President read everything (`view.all`).
- Real photos need a public Storage bucket (`gallery-photos`). Until the owner creates it, local
  testing uses a stand-in for Storage, and the runbook says how to create the bucket.

## SCOPE
1. **Album list ("Gallery Management"):** albums with title, category, photo count, cover, and
   Draft or Published, filterable by status, newest first.
2. **Create and edit an album:** title, one of the five categories, and an **optional** link to an
   event from a drop-down (an album can be saved and published without one). New albums are drafts. The same out-of-date check as events and sponsors (someone else
   changed it first, so nothing is overwritten).
3. **Add photos** (each also gets a small copy for the Gallery grid, about 480 px on the long side): choose one or several files; each is uploaded on its own (JPEG, PNG or WebP, up
   to 5 MB each), with a short **description for screen readers (required)** and an optional
   caption. If one fails, the others still save and the officer is told which one.
4. **Manage photos:** edit the description or caption, move a photo up or down (the first photo is
   the album's cover), and remove a photo. A removed photo's file is deleted from storage.
5. **Publish and unpublish:** an album can be published only with at least one photo, and every
   photo must have a description. Unpublishing hides it from the public site again.
6. **Delete a draft album** (and its files) after a second click, like events. A published album
   must be unpublished first.
7. Audit: every create, edit, upload, edit, reorder, remove, publish, unpublish and delete is
   recorded with ids and fixed words only (never titles, captions, descriptions or file names).
8. Runbook: creating the public `gallery-photos` bucket.

## CONSTRAINTS
- Writing: `content.manage` with the second factor. Reading the management pages: `content.manage`
  or `view.all`. Everyone else is refused; FastAPI enforces it.
- The secret key is read by FastAPI only: never by Next.js, the browser, logs or Git.
- File type is judged from the contents, never the name; the server chooses the file name
  (`gallery-photos/<random>.<ext>`); no SVG; location data is removed.
- A photo in a published album is public to anyone who has its address. A draft album's photos
  also sit in a public bucket: the address is random and shown nowhere public (accepted for events
  and sponsors; same here).
- A cap on photos per album and on the size of one request, so one page cannot be used to fill the
  storage (see question 3). Only the gallery pages get the larger upload limit; every other limit
  stays.
- Removing a photo deletes its file only when no other record uses it (media assets are shared
  between records).
- The public pages and API never return drafts or unpublished items (already true; keep the tests).
- Tests use a stand-in for Storage; they never call Supabase. The local sample albums keep
  working without real files.
- Nothing is sent to anyone.

## DECISIONS (my proposals; say if any is wrong)
1. **Who:** the Secretary and Content Manager write; the President and Vice President read only; the
   Treasurer sees nothing.
2. **Categories:** the five that exist (Events, Cultural Activities, Community Service, Youth
   Programs, Meetings), fixed in code. No category editor.
3. **Description is required** for every photo (it is the alt text the Blueprint asks for); the form
   suggests the album title as a starting point. The caption is optional.
4. **Bucket:** a separate public bucket `gallery-photos`, so event, sponsor and gallery files stay
   apart.
5. **Consent note:** the upload form reminds the officer that they are responsible for having
   permission to publish photos of people, especially children (as for event pictures).
6. **Cover:** always the first photo. There is no separate cover picker.
7. **First slice only:** no cropping, no drag-and-drop ordering (up and down buttons), no zip or
   Google Drive import, no photo comments or downloads, no members-only albums.

## QUESTIONS FOR THE OWNER
1. **Thumbnails (owner: yes, now).** Stored photos are shrunk to 1600 px on the long side. The Gallery grid would load
   those for every tile, which is slow with big albums. Should I also store a small copy (about
   480 px) for the grid now? It needs one small database change and a second file per photo. I
   propose **yes, now**, because adding it later means re-processing every photo already uploaded.
2. **Who can write (owner: yes, both).** Is it right that both the Secretary and the Content Manager can manage the
   gallery (they both hold the content permission)?
3. **Limits (owner: yes).** I propose **at most 100 photos in an album**, 5 MB each. Is 100 enough, and is 5 MB
   (a normal phone photo, shrunk on upload) fine?
4. **Deleting (owner: yes).** I propose a **draft album can be deleted**, a published one must be unpublished
   first, and any photo can be removed at any time. Is that how you want it, or should deleted
   albums be kept hidden for a while instead?
5. **Linking to an event (owner: optional, nice to have; it is in scope).** Should an album be linked to an event from a drop-down of events (the
   column exists), or is that not needed yet?
6. **Existing photos (owner: add bulk import).** I have made it the follow-up task ADM-012b, built right after this one, so that this task stays small enough to review. Say so if you want it inside this task instead. Do you already have albums to load? If so, uploading them here by hand is
   slow for many photos, and a bulk import (ADM-012b) would be a separate task. How many photos,
   roughly?

## DEFERRED
Bulk or zip import of photos (ADM-012b, next: staged, previewed and checked before anything is saved), drag-and-drop ordering, cropping and rotating, a category editor, members-only
albums, photo downloads, newsletters (a separate admin task), and moving the event picture field to
use the shared media records.

## ACCEPTANCE CRITERIA
- [ ] Each photo has a small copy that the Gallery grid uses; the viewer uses the full-size one.
- [ ] An officer can create an album, upload photos with descriptions, order them, publish it, and
      see it on the public Gallery with the right cover, count, captions and descriptions.
- [ ] An album cannot be published without a photo, or with a photo that has no description.
- [ ] A photo can be edited, moved and removed; the removed file is deleted from storage.
- [ ] Wrong types, oversized files, disguised files and files over the album cap are refused; one
      failed photo does not lose the others.
- [ ] A draft album can be deleted with its files; a published album cannot.
- [ ] Unauthorized people, the Treasurer, and officers without the second factor cannot read or
      change anything; the President and Vice President can only read.
- [ ] Someone else's change is never overwritten without a message.
- [ ] Drafts and unpublished photos never appear on the public site.
- [ ] Every change has an audit entry holding no titles, captions or file names.

## VALIDATION
- [ ] lint and type checks
- [ ] unit and integration tests, including uploads with the Storage stand-in, ordering, publish
      rules, the permission matrix, and the migration (if any) upgrading and downgrading
- [ ] full browser suite and smoke test in the isolated Docker stack, including the larger upload
      limit on the gallery pages only
- [ ] screenshots on desktop and phone
- [ ] manual check by the owner with the real bucket
- [ ] security review
