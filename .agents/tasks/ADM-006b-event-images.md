# ADM-006b — Upload an event picture

Status: built; automated checks and security review done. Unticked items wait for the storage setup, the owner's check and CI. Built before PUB-008.

## ROLE
Full-stack implementation agent (fastapi, nextjs, testing and security-review skills). Security
review is mandatory: file uploads and a privileged Supabase key.

## TASK
**User story:** As a Secretary, I can attach a picture while adding or editing an event, so that the
public event page shows it.

**Goal:** choose, save, replace and remove one picture per event.

## CONTEXT
**Blueprint reference:** v3.5 sections 30.6 (storage) and 13.
**ADR reference:** 003, 007, 008, 010, 011, 013.
**UI reference:** the public event card and detail page; the Add Event form from ADM-006.
**Dependencies:** ADM-006. A public Storage bucket and the project's secret key.
Reuse `events.image_path` (a relative storage key) and `frontend/src/lib/media.ts`.

## SCOPE
1. A picture field on Add Event and Edit Event, chosen before saving, with the current picture and a
   way to remove it.
2. The web server passes the file to FastAPI, which checks it and stores it in Supabase Storage.
3. If the picture fails, the event's text is still saved and the officer is told.
4. Public event pages show the picture; without one they keep the placeholder.
5. Raise the request size limit for this upload only, in Next.js and Nginx. All other limits stay.
6. Runbook: creating the bucket and setting the key and `MEDIA_BASE_URL`.

## CONSTRAINTS
- Upload and remove: `content.manage` with the second factor. Audited.
- The secret key is read by FastAPI only: never by Next.js, the browser, logs or Git.
- The file's type is judged from its contents, not its name. The server chooses the file name.
- No SVG (it can carry code).
- The same out-of-date check as other event changes.
- Replaced and removed files are deleted from storage.
- Tests use a stand-in for Storage; they never call Supabase.

## DECISIONS (owner agreed to all, 2026-12-19)
1. **Types and size:** JPEG, PNG or WebP, up to 5 MB.
2. **Location data:** phone photos can record where they were taken. The API removes this
   and shrinks large pictures, which needs one new library (Pillow).
3. **Draft pictures:** the storage area is public, so a draft's picture can be opened by anyone who
   has its exact address. The address is random and not shown anywhere public. Accepted.
4. **Description:** the event title is used as the picture's text for screen readers.
5. **Photos of people:** the officer uploading is responsible for having permission, especially for
   children; the form says so.

## OWNER SETUP (before the manual check)
In the UAT Supabase project: create a public bucket `event-images`, then put the secret key in
`backend/.env` and the bucket's public address in `frontend/.env.local`. Never paste the key in chat.
Local testing therefore stores files in the UAT project.

## DEFERRED
Gallery uploads, sponsor logos, cropping, several pictures per event, drag and drop.

## ACCEPTANCE CRITERIA
- [ ] A picture chosen on Add Event appears on the published event's card and page.
- [x] It can be replaced and removed, and the old file is deleted.
- [x] Wrong types, oversized files and disguised files are refused.
- [x] Unauthorized people and officers without the second factor cannot upload or remove.
- [x] The secret key appears nowhere outside the API's environment.
- [x] Every change has an audit entry.

## VALIDATION
- [x] lint and type checks
- [x] unit and integration tests
- [x] smoke test of the size limits
- [x] screenshots on desktop and phone
- [ ] manual check with the real bucket
- [x] security review
