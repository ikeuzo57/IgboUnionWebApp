# PUB-008b — Sponsor logos

Status: decisions agreed 2026-12-21; built, security review and owner's check pending. Branch is stacked on PUB-008, so merge PUB-008 first.

## ROLE
Full-stack implementation agent (fastapi, nextjs, testing and security-review skills). Security
review is mandatory: file uploads reuse the privileged Supabase key.

## TASK
**User story:** As a Secretary, I can attach a logo while adding or editing a sponsor, so that the
Home page shows the business's logo instead of a letter circle.

**Goal:** choose, save, replace and remove one logo per sponsor.

## CONTEXT
**Blueprint reference:** v3.5 sections 30.6 (storage) and 13.
**ADR reference:** 003, 007, 008, 010, 011, 013.
**UI reference:** the Home page sponsor carousel; the sponsor form from PUB-008.
**Dependencies:** PUB-008 and ADM-006b merged. Reuse `app/images.py`, `app/storage.py`,
`frontend/src/lib/media.ts` and the picture field/preview from `EventForm`.

## SCOPE
1. Migration 0010: nullable `logo_path` (a relative storage key) on `app.sponsors`.
2. A logo field on Add Sponsor and Edit Sponsor: choose before saving, preview, Clear chosen logo,
   Delete logo.
3. FastAPI checks and stores the file (same pipeline as event pictures) under `sponsor-logos/<uuid>.<ext>`.
4. If the logo fails, the sponsor's text is still saved and the officer is told.
5. The public sponsors API returns the logo address; the Home carousel shows the logo, and keeps
   the letter circle for sponsors without one.
6. Raise the request size limit for the sponsor pages only, in Next.js Server Actions (already 6 MB)
   and Nginx (`/admin/sponsors`). All other limits stay.
7. Runbook: creating the bucket.

## CONSTRAINTS
- Upload and remove: `content.manage` with the second factor. Audited (ids and fixed words only).
- The secret key is read by FastAPI only.
- File type judged from contents; server chooses the file name; no SVG.
- Same out-of-date check as other sponsor changes.
- Replaced and removed files are deleted from storage.
- Tests use a stand-in for Storage; they never call Supabase.
- Logo alt text is the business name; the logo is shown inside a fixed frame, never stretched.

## DECISIONS (for the owner)
1. **Types and size:** JPEG, PNG or WebP, up to 5 MB. PNG and WebP keep transparency, which suits logos.
2. **Location data:** removed from the file, as for event pictures. No new library.
3. **Bucket:** a separate public bucket `sponsor-logos`, so event and sponsor files stay apart.
   Hidden sponsors' logos can be opened by anyone who has the exact random address. Accepted, as for events.
4. **Frame and tip:** the form tells officers to use a square or wide logo on a plain or
   transparent background, at least 400 px wide; the preview shows the Home frame.
5. **Permission:** the officer uploading is responsible for having the business's permission to
   show its logo; the form says so.

## OWNER SETUP (before the manual check)
Create a public bucket `sponsor-logos` in the UAT Supabase project. The existing secret key and
`MEDIA_BASE_URL` are reused. Local testing stores files in the UAT project.

## DEFERRED
Cropping, several logos, drag and drop, a "Become a Sponsor" enquiry page.

## ACCEPTANCE CRITERIA
- [ ] A logo chosen on Add Sponsor appears on the Home page once the sponsor is published.
- [ ] It can be replaced and removed, and the old file is deleted.
- [ ] Wrong types, oversized files and disguised files are refused.
- [ ] Unauthorized people and officers without the second factor cannot upload or remove.
- [ ] Sponsors without a logo still show the letter circle.
- [ ] Every change has an audit entry.

## VALIDATION
- [ ] lint and type checks
- [ ] unit and integration tests
- [ ] smoke test of the size limits
- [ ] screenshots on desktop and phone
- [ ] manual check with the real bucket
- [ ] security review
