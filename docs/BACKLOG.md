# Backlog

Known follow-ups, none of which blocks feature development. Each names the task that must finish it. Move an item into a task file when that task starts, and delete it here when done.

## Before UAT is public (infrastructure task, FND-008)

- Restrict `/api/v1/health/ready`. (The database statement, lock and idle timeouts are set on the API role by the runbook SQL.) (Request rate and body limits are done in `infrastructure/nginx/default.conf`: 6 a minute per address for the two forms, 20 a second for the rest of `/api/v1/`, 40 kB bodies. Still needed here: Cloudflare real-IP handling, below.)
- **Real client address (required before going public):** Nginx counts limits per address. Behind Cloudflare it sees Cloudflare's address, so one address would limit every visitor. Add `set_real_ip_from` for Cloudflare's published ranges and `real_ip_header CF-Connecting-IP`, and only accept traffic from Cloudflare.
- Run migrations with a separate database role; limit the API role to data access on `app`. Built in FND-004 (`MIGRATION_DATABASE_URL`, the role SQL in `docs/runbooks/supabase-uat.md`, tested on a two-role local database); done once the owner has run the runbook against the UAT project.
- The API's interactive docs (`/api/v1/docs`) are on in every environment except production, so on UAT they are public. Decide whether to restrict them in Nginx or turn them off for UAT before it goes public.
- Account ownership: the Supabase organization has one Owner and one Administrator. Before production, add a second Owner (a Union officer), turn on two-step login for every Owner and Administrator, and keep a checklist of who owns the Supabase, DigitalOcean, Cloudflare, domain and GitHub accounts for the handover.
- Network Restrictions in Supabase were skipped for UAT (a paid-plan feature at the time; Free plan in use). Revisit with the Droplet's address and for production.
- Confirm `app` is not in the Supabase Data API's exposed schemas: runbook step 2, verified by `infrastructure/supabase/check-uat.sh`.
- Move the database connection from `sslmode=require` to `verify-full` with Supabase's CA certificate (mounted into the API container), so the server's identity is checked as well as the encryption. Enforce SSL and Network Restrictions cover the gap until then.
- Pin the `postgres:17-alpine` image used by `infrastructure/supabase/check-uat.sh` to a digest.
- Supabase connection mode and TLS: proposal is the session pooler with `sslmode=require`, which the API and Alembic now insist on outside local development; the owner confirms the mode.
- No `db` service or local default credentials in the Droplet Compose file.
- Security headers in Nginx (CSP, nosniff, referrer policy, frame ancestors).
- Monitor `/api/v1/health/ready`, not the status of `/events`: the list streams a loading screen first, so a failing API shows the error page with status 200.
- Add a secret scan, dependency scan and OpenAPI diff to CI (playbook section 10).
- Gallery photos: create the public Storage bucket, set `MEDIA_BASE_URL` for the web container (unset locally, so pages show placeholder tiles), and allow the bucket host in the CSP `img-src`.

## Before the pages go public (owner input, pages tasks)

- Real hero and event photos (placeholders for now) and the exact footer wording.
- Phone navigation: the prototype has none, so header links are hidden below 1024 px. Design a menu for approval.
- Switch on the inactive header, footer and "Host an Event" entries as their pages are built.
- About Us (PUB-003): add owner-approved text for Our Mission & Vision (the mission part), Our Values, History & Heritage, Leadership and Community Impact. Add each to `frontend/src/content/about.ts` and to the section menu in `frontend/src/app/about/page.tsx`. Leadership names need each person's consent. Also supply the About banner photo (statue and the Arch); the banner is plain green until then.
- About Us header menu: the "About Us" chevron suggests a dropdown that does not exist. Decide whether to add one listing the About sections.
- Banner photos for Gallery, Membership and Contact (the shared `PageBanner` is plain green until supplied).
- About menu active state: the prototype highlights the current section; the page always highlights the first item and does not track scrolling. The menu icons are generic stand-ins for the prototype's.
- Browser tests: the header navigation test is skipped on phones until the phone menu exists. Remove the skip in `frontend/e2e/about.spec.ts` when it does.

## Queued pages (task files drafted; owner input needed)

- PUB-004 Gallery: Supabase Storage for real photos and an upload path (admin task); the photo-consent practice for identifiable people; whether gallery categories should be editable.
- PUB-005 Newsletters: DEFERRED to v2 (owner decision, nice to have); the header link, footer link, footer subscribe form and Home stats tile are hidden, and the `newsletters` stat stays in the API. Restore them when it is picked up. Needs: Supabase Storage for PDFs so View and Download work; scheduled publication (deferred to the admin task); footer newsletter subscribe form (needs an email provider).
- PUB-006 Membership: built with a single membership and no prices. The owner confirmed there are no membership types or age brackets; the dues amount (and whether to show it) is still to be confirmed. Join Now now opens the application form at `/join` (MEM-001/002). The "Receive newsletters and updates" benefit is omitted while newsletters are deferred. Banner photo still to be supplied.
- PUB-007 Contact: built with the form only. The owner still supplies the real address, email, phone and office hours (set them in `frontend/src/content/contact.ts`; the details column and a static map then get added). Still needed: email notification through Brevo (until then nobody is told a message arrived; messages sit in `app.contact_messages`), an admin inbox (built: ADM-007), and a retention period for stored messages (proposed 12 months, not enforced).

## Membership application (MEM-001/002, built; review and approval follow)

Decisions taken while building, to confirm with the owner:

- Date of birth (changed in MEM-002b, 2026-12-22): only the birthday (month and day) is stored, never the year, and the applicant ticks "I confirm I am 18 years of age or older" because the server can no longer check it. Marital status (single or married) is collected because dues differ.
- "How they heard": a fixed list (friend or member, event, social media, church or community group, somewhere else) plus an optional note for the last. Wording of the options is a proposal.
- No constitution or participation statement is collected.
- Privacy notice: the draft in `frontend/src/content/join.ts`. The executive committee or counsel must confirm it before launch. It points to the Contact page for privacy questions; replace that with an official privacy email once the Union has one.
- Retention: rejected and withdrawn applications are kept; proposed limit 12 months, not enforced until an admin task exists.
- Age is checked against the server's UTC date, so a birthday can be off by a few hours at the boundary.

Still to build or decide:

- Applicants are not emailed anything (no provider yet): the form only shows an on-screen confirmation. The Brevo task should send a receipt and, later, the approval and invitation.
- The review queue, approve and reject are built (MEM-003 to MEM-005). Still to build: request more information (needs the email provider), the Supabase invitation (MEM-006) and activation (MEM-007).
- **MEM-006 must stop an invited person's application being rejected** from the review screen; today an approved application can be rejected to correct a mistake. It invites those already approved, and nobody has been told of a decision until then.
- **Application review, low security findings (MEM-003 to MEM-005), to take up with the audit viewer and monitoring:** refused decisions (own application, no permission) are not audited; audit entries have no request id; nothing limits or alerts on an officer reading every application quickly; the own-application check compares exact email addresses, so a second address gets round it (compare accounts once MEM-007 links them); rejecting after approval overwrites who approved, which then survives only in the audit log.
- **Before real applicants (needs the owner's wording):** the privacy notice must say which officers see applications, then bump `PRIVACY_NOTICE_VERSION`.
- The approval step mentions the dues amount; the amount and who sets it are undecided.
- The Nginx rate and body limits already cover `POST /api/v1/new_membership`; real client address handling is the remaining item (see "Before UAT is public").
- When an officer can read applications, every read and decision needs an audit entry, and the birthday and marital status are shown only where review needs them.

Security review findings kept for later (no critical or high findings; the privacy-notice version, hidden-character and Unicode-email findings were fixed):

- **Emails are not verified (medium). Owner decision: the Supabase invitation will be the check (MEM-006), so no separate verification is built now.** Until then, anyone can apply first with another person's address and made-up details; that open request blocks the real person, whose own submission is silently dropped while they are told "received". Officers must treat every request as unverified. MEM-003 to MEM-006 should: show possible duplicates on the review screen, let an officer reject a request (which frees the address), give people a way to say "I applied but heard nothing" (the Contact page), and only count an address as taken once its invitation is accepted. Do not take UAT public to real applicants before MEM-006, or accept that risk knowingly.
- **Privacy notice wording:** the server records a version (`PRIVACY_NOTICE_VERSION` in `backend/app/modules/applications/service.py`) with each acceptance. Change it whenever `frontend/src/content/join.ts` changes the notice.
- **Waiting on the shared lock (low):** each application and Contact request waits on one database lock while holding a connection, so a burst could briefly use up the pool. Use `pg_try_advisory_xact_lock` or a short `lock_timeout`, together with the Nginx limits.
- **The per-address limit rarely applies (low):** the one-open-application rule already limits an address, so the 3-per-hour rule only matters after a rejection. Harmless; keep or drop.
- **Downgrading migration 0006 deletes every application (low):** guard it in the deploy runbook; never run it against production.
- **CSV exports:** when applications can be exported, escape cells that begin with `=`, `+`, `-` or `@`.
- The Supabase Data API exposure check for the `app` schema matters more now that the schema holds dates of birth.

## Meeting minutes and member email (future feature, needs its own task)

Minutes are not newsletters. The Blueprint gives them their own `meeting_minutes` table with a visibility level (public, members, executive-only); newsletters are public by design.

- Upload: an authorized officer uploads the monthly minutes PDF and chooses the visibility. Needs sign-in, roles, Supabase Storage and audit logging, so it follows the auth and Meetings tasks.
- Reading: members open minutes in the member portal after signing in. Executive-only minutes stay hidden from other members.
- Email: send members a notice with a link to the signed-in page, not the PDF attached. Needs an email provider (Brevo), an opt-in and opt-out decision and a send log. Sending cannot be undone, so an officer confirms each send.
- Newsletters are deferred to v2, so nothing here depends on them.
- Decisions needed: who may upload and publish minutes; who sees each visibility level; whether members may opt out of email; retention period for minutes.

## Logging, audit and monitoring (needs its own tasks)

Today the app logs only a few fixed-text events: the database being unavailable, and the
Contact form's refusals (trap field, per-address limit, overall cap). Nothing a visitor
typed is ever logged, and a test checks this. Accepted messages, oversized requests and
requests in general are not logged, and there is no audit trail yet.

1. **Application logs** (small task, before UAT is public):
   - Structured JSON logs with a request ID on every request, plus method, path, status
     and duration.
   - Never log names, emails, phone numbers, dates of birth, message text, tokens or
     passwords.
   - Keep logs on the Droplet with Docker log rotation, and set the retention period.
2. **Security events:**
   - Log trap-field hits, limit hits and oversized requests.
   - After sign-in exists, also log failed logins and permission denials.
   - Per-visitor counts need the real client address, which depends on the Nginx and
     Cloudflare real-IP setup in the infrastructure task.
3. **Audit log** (with the first admin task; required by the project rules for sensitive
   mutations):
   - An append-only table in the database, separate from application logs.
   - Records who did what to which record, and when. It stores record IDs, never personal
     details.
   - Covers application approve and reject, reading and archiving Contact messages, role
     changes and dues edits.
4. **Monitoring:**
   - Uptime check on `/api/v1/health/ready`.
   - Alerts on spikes of 429 and 5xx responses.
   - Decide who is notified and how.

Open decisions: log retention period. (The audit log viewer is built: ADM-008; Tech and the President as second Super Admin read it.) (The Contact inbox
"read by" record is the audit log: ADM-007.)

## Events management: follow-ups (ADM-006)

- Event pictures are built (ADM-006b). The public bucket, `MEDIA_BASE_URL` and `SUPABASE_SECRET_KEY` must also be set on the server (FND-008), with the bucket host in the CSP `img-src`. A failed delete leaves a stray file, named in the API log.
- Low security finding, accepted: the 6 MB request size applies to every Server Action reached through `/admin/events`, including anonymous ones; the Nginx post limit contains it.
- Still to build: registration, managing categories, restoring a cancelled event.
- Low security review findings, accepted for now: the audit log says which fields of an event changed, not what they said, and a deleted draft cannot be identified afterwards; nothing limits how long an event may last, so a mistyped year keeps it under Upcoming; saving an event whose times have seconds rounds them to the minute.
- When gallery management lands, deleting a draft that an album points to must be refused or audited.

## Sponsors: follow-ups (PUB-008)

- Still to build: a sponsor enquiry page behind "Become a Sponsor" and "Advertise Your Business", packages and payments, view and click counts.
- Low security review findings, accepted for now: the portal list stops at 200 sponsors without saying so; a 403 on a save (for example an expired second step) shows the general error; the public sponsor, stats and events answers carry no cache header, so a later Cloudflare "cache everything" rule would keep a hidden sponsor visible until the cache clears. Set a short cache time on all public answers when Cloudflare is set up (FND-008).

## Sponsor logos: security review follow-ups (PUB-008b)

No critical or high findings. Open, accepted for now:

- **Before UAT is public (medium):** `/admin/sponsors` now takes 6 MB bodies from anyone, like `/admin/events`, and shares the `auth_pages` rate limit with sign-in until the Cloudflare real-IP setup exists. Then give the large-body locations their own low-rate `limit_req` zone, or narrow them to the exact routes that take a file.
- A removed logo can stay reachable from Supabase or Cloudflare caches for up to a year (files are cached with `max-age=31536000`). Purge the cache if a business withdraws consent, or use a shorter age for this bucket.
- Logos of hidden or expired sponsors stay in the public bucket at a random address. A crash between upload and save, or a failed delete, leaves a stray file; a periodic job comparing the bucket with `logo_path` would clean up. Events have the same gap.
- Deploy order: migration 0010 before the new API, and the `sponsor-logos` bucket before using logos (without it uploads answer 503).
- Event picture audit entries do not yet record file names, and removing a picture that is not there still bumps the version; sponsors now do both correctly.

## Gallery management: follow-ups (ADM-012)

- **Bulk import of photos** (ADM-012b, next): staged, previewed and checked before anything is saved. Uploading by hand is one photo per request and slow for hundreds.
- Not built: drag-and-drop ordering (up and down buttons only), cropping or rotating, a category editor, members-only albums, downloads, and moving the event picture and sponsor logo onto the shared media records.
- **A photo taken down** is deleted from storage at once, but a browser that already has it can keep showing it for up to a day (gallery photos are cached for one day, not a year). Unpublishing hides the album page but not the photo addresses, which are random and unlisted: a takedown that must be immediate needs the file deleted (Remove photo), and a CDN purge once a CDN sits in front of the bucket.
- **Uploads share the web server's form-post budget** only in the sense that they have their own: about 40 a minute after a burst of 15 (`gallery_posts` in the Nginx config), and the uploader spaces photos about 3 seconds apart after the first 8. Behind Cloudflare the real-client-address setup (already a go-live condition in the Nginx config) is needed, or everyone shares one budget.
- The first photo is the cover; there is no separate cover picker.
- **Security review (ADM-012):** no critical or high findings. Fixed before merge: the last photo of a published album cannot be removed (unpublish first), changing, moving, adding or removing a photo now makes an old view of the album stale, so publishing from an old page is refused, photos are cached for a day instead of a year, a file still held by another album is never deleted, a caption that is not plain text is refused instead of dropped, and gallery uploads got their own rate-limit zone. Accepted: server actions are picked by a header, so any action can be posted to the gallery path with a 6 MB body (same as events and sponsors), and photos added to a published album are public at once (the form says so).

## Image module: follow-ups (IMG-001)

- **No page uses it yet.** IMG-002 adds the upload and preview pages, the focal-point picker and the responsive display; IMG-003 attaches pictures to records, publishes them (copying approved sizes to a public bucket), replaces them and moves events, sponsors and the gallery over one at a time. Until then the old uploaders keep working unchanged.
- **Benchmark (1 CPU, 2 GB container, 2026-12-27):** the largest accepted photo (24 megapixels, 7.7 MiB) takes about 6 s for a hero picture and 0.5 to 1.4 s for the other purposes; one photo at a time peaks near 290 MB; two at once take no less total time (16 s against 13.6 s) and use about 550 MB. So one slot is the default. This should be confirmed on the real server once it exists.
- **The API names differ from the Blueprint's proposal** (section 33.5 said PATCH and DELETE): changes are POSTs (`POST /media/images/{id}` and `POST /media/images/{id}/delete`), like the rest of the officers' API, and an upload is a raw body with query fields rather than multipart, as the gallery uploader does. This avoids a new dependency.
- **Needs a private bucket** `media-staging` in each Supabase project (the owner creates it). Not needed locally.
- **Not built:** archiving (the column exists), the publish step and public copies, replacing a picture, JPEG fallback sizes (WebP only, the owner's choice), a scheduler for the cleanup command (run by hand for now).
- **The cleanup command** removes unused pictures 30 days after upload (or after they were last released) and unfinished uploads after an hour; a dry run lists them. Run it only with the owner's go-ahead.
- **Two photo limits exist side by side** until IMG-003: the old uploaders allow two photos being worked on at once; the new module has its own limit. A few photos could briefly overlap.
- **Security review (IMG-001):** see the completion report.

## Executive Dashboard: follow-ups (ADM-013)

- **Money per event is not recorded**, so the prototype's "Top Performing Events" with dollar amounts shows
  **Best Attended Meetings** instead (owner decision, option A). Option C, recording income per event so the
  dollar bars work as drawn, may come later: it needs a way to enter income after each event, a migration, and
  a decision on who enters it.
- **"Total Goal" is what was charged in the range** (obligations created in it), not a typed target. Payments
  toward charges made before the range also count as collected, so the percentage can read high early in a
  year (it is capped at 100) and "Pending" is never below zero. If the Union wants a yearly target, it needs a
  settings screen.
- **Membership growth counts members who had joined by each month's end and does not subtract leavers**: the
  date a member became inactive is not recorded (the member changes keep a note without old and new values).
  Recording the date and the old and new status of each change would make the chart exact from then on.
- **Visible to every officer, the Tech account included** (owner decision, 2026-12-30): they see the totals and
  recent payments with first name, last initial and amount paid, but never a balance, what is owed or a payment
  history. Remove Tech from it if the need arises (`officer_user` in `dashboard/router.py` and the Dashboard
  entry in `frontend/src/lib/portal.ts`).
- **Not built from the prototype:** the bell, a photo (initials are not shown either: the header names the
  signed-in email and role), the Newsletters, Documents, Reports & Analytics and Settings menu items, a
  newsletter line in Recent Activities, exports.
- **The dashboard keeps the Admin Portal's frame** (light side menu) rather than the prototype's dark green
  one, so every admin page looks the same.
- **Small groups are hidden (security review).** Charged, pending, the percentage and awaiting-approval are left out when fewer than 5 members are in them, and Recent Activities ignores the date range (always the latest ten), so a short range cannot isolate one member's charges or walk payments back into a history. **Still possible for a determined officer:** comparing the dashboard before and after an approval, or subtracting two long overlapping ranges, can show roughly what one change added. Totals shown live cannot fully prevent that. If the Union needs more, show whole calendar years only, round the figures, or take the Tech account off it.
- **Recent Activities is built from our own tables and the audit log's publish entries**; a publication whose
  event, album or sponsor was later deleted is left out. Reading the dashboard is not audited.

## Member portal: follow-ups (MEM-008)

- **Nobody can sign in as a real member yet.** The invitation that links a sign-in to a member (MEM-006) waits
  for the Union's email domain (the Brevo account exists, there is no domain). Until then
  `python -m app.link_member` links a test account by hand; it runs only against a database on this machine
  (no override), so UAT members cannot be linked this way: they wait for invitations. When invitations are built, accepting one must do what the command does (set
  `members.auth_user_id`, grant MEMBER) in one transaction, and the command can then be retired.
- **Not built (left out of the menu, as the owner decided):** My Profile and Update Profile, Newsletters,
  Documents, Member Directory, Support, the notifications bell, the member's photo (initials are shown),
  online dues payment ("How to pay your dues" explains instead; **the wording is placeholder: ask the owner
  for the real text, now "contact the Treasurer"**).
- **"Latest Announcement" is the next upcoming event** (labelled "Next Event"): there is no announcements
  feature. A former member (status inactive) sees "not linked to an active member record".
- **Attendance is shown as present out of the Union's 10 meetings a year**, and the ring and percentage are
  of the meetings held so far. Only the final status of a corrected record is shown, never the reason.
- **Officer and member in one account:** signing in sends them to the account page (as before), which links to
  both portals; the Admin Portal's side menu has no direct "Member Portal" link yet.
- **No screenshots yet** of the member pages with real data (they sit behind a member sign-in).
- **Second step for members.** A member who switches on an authenticator is asked for its code before the
  member pages open (the page checks with Supabase). FastAPI cannot tell from a password-only token that an
  authenticator exists, so a direct API call with such a token still answers: members are not required to
  have one (owner decision, ADR-013).
- **Small, left as is:** an expired token between the page's two calls shows "not linked" instead of the
  sign-in page; sign-in now always asks FastAPI who the person is (up to 8 s if it hangs, then continues);
  payment and meeting ids are sent to the member although they open nothing.

## Gallery photos: follow-ups (IMG-003c)

- **Publish and take-down work a few photos at a time** (3 to copy, 8 to remove per call) because one request
  cannot move 400 files. An album is public only when every photo is copied. A publish or unpublish left
  half done leaves public copies of a draft album's photos (random names, not listed anywhere): the album
  page then shows "Finish Removing Public Copies", and `python -m app.media_cleanup --confirm` also removes
  them (the dry run lists them). If storage will not delete a file during an unpublish the page says so and
  the file names are in the Audit Log (`media.unpublish_incomplete`); clean-up cannot find those, because
  the database no longer holds their keys (remove them by hand).
- **Cache lifetime is one day** for gallery copies (photos of people), so a taken-down photo can stay in a
  browser or Cloudflare for a day, and a saved copy cannot be recalled. Events and sponsors stay at one year.
- **Photos already in albums are not converted** (old `gallery-photos` bucket, 480 px thumbnail, full file
  up to 1600 px): they can still look soft in the grid. Removing one still deletes its file at once.
- **Editing a library photo's description from an album changes it everywhere** the photo is used.
- **Removing a photo or deleting a draft album can leave public files** behind if storage is down; they are
  logged by their random names and `media_cleanup` finds the ones whose keys are still recorded.
- **Nginx.** `infrastructure/nginx/default.conf` now has a dedicated `= /admin/images/upload` location (12.1 MB
  body, 30 uploads a minute after a burst of 10, 4 at once per address, 90 s timeouts), checked by the smoke
  test; `/admin/gallery` no longer takes a large body (each photo added is one small form post, still limited
  to 40 a minute, which the uploader spaces out). The 6 MB allowance for `/admin/events` and
  `/admin/sponsors` is no longer needed and can be trimmed. The server (DigitalOcean) setup is still on hold,
  so none of this runs outside the local Docker stack yet.
- **Bulk import (ADM-012b)** is still to do; it should reuse the library upload and "add to album" steps.

## Sponsor logos: follow-ups (IMG-003b)

- Same bucket needs and takedown behaviour as event pictures (see the IMG-003 section): public files have
  random names and a one-year cache; `media.unpublish` lists the file names for a manual Cloudflare purge.
- **Copies exist while a sponsor is published, even outside its first/last day shown** (owner decision): a
  logo of a sponsor whose dates have passed is still reachable by its address until the sponsor is hidden.
- **SVG logos are refused** (hidden scripts); the business must send a PNG. A safe SVG converter would be its
  own task.
- **Logos need no description**; Home uses "<name> logo". A logo shared between a sponsor and an event is
  not possible (purposes differ), so the event description rule never applies to a logo.
- **Gallery photos (IMG-003c)** still use the old uploader and public bucket, so they can still look soft.
- **A slow publish can be reported as failed.** Next.js gives the API 8 s; copying four sizes to the public
  bucket can take longer, so the officer may see the "nothing was changed" notice although the API finished.
  Reload the page to see the real state. A longer timeout for publish/attach (events too) is a small follow-up.
- **Nginx.** `infrastructure/nginx/default.conf` still allows 6 MB on `/admin/sponsors` (and events) for the
  old file upload; with the new design a small default is enough. Trim it when the Nginx upload location
  from IMG-002 is set up.

## Event pictures: follow-ups (IMG-003)

- **Public bucket.** `media-public` must exist (public) in UAT and later production before an event with a
  library picture can be published; without it publishing answers 503 and the event stays a draft.
- **Removed pictures can linger.** Public files have random names and a one-year cache lifetime; after
  unpublishing, Cloudflare or a browser may still serve a copy until it expires, and a copy someone
  saved cannot be recalled. For an urgent removal purge the file's address in Cloudflare by hand: the
  Audit Log entry `media.unpublish` lists the public file names that were taken down (random names,
  no personal data), and `media.unpublish_incomplete` lists any that storage would not delete.
  `python -m app.media_cleanup` also takes away copies an interrupted unpublish left (dry run lists them).
- **Not done (low):** if the database connection drops right after a publish commits, the copies are
  removed although the rows say they exist (publish again to recreate them); a cancelled event's
  older-style `event-images/` file stays public (as before IMG-003); storage calls still happen
  before the final transaction, so two sessions publishing the same picture is covered by a lock
  and tests with one session standing in for both.
- **Sponsors (IMG-003b) and gallery (IMG-003c)** still use the old one-file uploaders and public
  buckets; the blur is fixed only for events until then. Each new owner must add its own "is it
  published" test to `media/publication.py: is_published`.
- **Old event pictures** (`events.image_path`) are not converted. Replacing one deletes its old file.
- **Alt text can be removed after publishing** from the Images page; the public page then falls back
  to the event title. Consider refusing to clear the description of a picture a published event uses.
- **A published event's picture is public at once**; no per-picture switch (owner decision).
- **New draft events** get their picture after the first save (the picture is a separate step, so a
  picture never depends on whether the text could be saved).
- **UAT evidence still to do** (server setup on hold): visual checks on the real site at 375, 768,
  1440 and 1920 px, upload/publish load and storage figures, backup and restore of the buckets.

## Images page: follow-ups (IMG-002)

- **A list endpoint was added to the media API** (`GET /api/v1/media/images`, finished pictures newest first, filter by use, 24 a page, `content.manage` or `view.all`), because the Images page needs one. Pictures made before the module (no purpose) and ones still being made are not listed. It does not say whether a picture is in use: deleting an used one answers 409 and the page says so.
- **Upload route:** the browser sends the picture to `/admin/images/upload` on the site itself (same-origin check, raw body, 12 MiB counted as it arrives, a retry key from the browser), which passes it to FastAPI with the officer's sign-in held on the server. `proxyClientMaxBodySize` is raised to 13 MB in `next.config.ts` because the sign-in proxy otherwise keeps only the first 10 MB of a body. **Before any live page uploads, Nginx still needs a dedicated location for this address** (12 MB bodies, a per-person rate limit); the rest of the site keeps its smaller limit.
- **Private previews** go through `/admin/images/file/<id>/<size>`, `no-store`, never through Next's image optimizer.
- **Not built (IMG-003 and later):** attaching a picture to a record, publishing public copies, replacing, the event, sponsor and gallery forms using the picker, the member avatar screen (needs member sign-in), the Home banner. The public pages still load one 1600 px file for every frame, so small event frames look rough until IMG-003 moves them over (check the events list and Home frames with a real photo then).
- **Browser evidence:** the Images pages sit behind officer sign-in with a second step, so automated browser screenshots of them are not possible without a test account; the browser test covers the sign-in redirect and the pages are covered by component tests. The owner's hands-on check is in `build_instruction.md` ("Try the Images page").
- **Security review (IMG-002):** no critical or high findings. Fixed before merge: the upload route asks FastAPI whether the person may upload before it reads the picture, and reads at most two pictures at once; the member photo list is left out for content officers who may not see members (an avatar can still be opened by its address); the description is no longer sent in the upload address (it is saved afterwards on the picture's page); the same-site check uses the visitor's own Host header only; the "already started" message no longer invites a second copy; the list fetches sizes in one query; the uploader no longer offers a profile picture (it needs a member, so it is added from the member screens later). **Still needed on the server before any live use (M1):** in Nginx, give only the exact address `/admin/images/upload` a `client_max_body_size` of about 12.1 MB, its own `limit_req` and `limit_conn` zone per person, and a `proxy_read_timeout` above 60 s, and keep the smaller limits everywhere else (today Nginx's 1 MB default refuses real uploads there, which is why nothing is exposed yet). The proxy layer in Next.js still copies up to 13 MB of a body before the route runs, so the Nginx limits are the part that protects memory.

## User roles: follow-ups (ADM-009)

- **Needs officers who can sign in.** An office can only be given to a member linked to a sign-in account, which needs invitations (MEM-006, on hold). Until then the page works for accounts made by hand.
- **Not built:** per-person permission overrides (ADR-009 forbids them), role scopes and committee roles, email notices of waiting requests (after Brevo), signing a person out when they lose an office (their roles are read on every request, so it applies at once, but an open page stays open), a report of who held which office over time.
- **The command still exists** (`python -m app.bootstrap_roles`) for the first Super Admin and emergencies. It now waits for any confirmation in progress, but it does not check the "at least two who can confirm" rule: use it with care.
- **Reasons and notes are free text** in a table that cannot be edited or deleted. The form asks people not to put personal details there; if one is typed, it can only be removed by a reviewed migration. The app's database role owns the table, so it could in theory switch the guard off (same as the other append-only tables).
- **No rate limit of its own** on role requests. Only Super Admins can ask, and the same change cannot wait twice, so the risk is small.
- **Search by email** is for the Super Admin who asks for changes (not for confirmers). It lists up to 50 members who can sign in.
- **Security review (ADM-009):** no critical or high findings. Fixed before merge: the confirmer's power is read again after waiting for the lock; a request cannot be applied once the person who asked has lost the power to ask; the people search is limited to the person who asks; the "at least one person who can ask" rule; sweeping expired requests in a fixed order; the command line waits for the same lock.

## Attendance: follow-ups (ADM-011)

- **Bulk Excel/CSV insert of past meetings and registers** (ADM-011b): staged, previewed and checked before anything is saved. The owner plans to load the paper history this way.
- **The member's own "My attendance" page** needs a member linked to their sign-in account: after invitations (MEM-006).
- **Executive meetings** (officers only), reports and exports, self check-in or QR, agendas and minutes, reminders are not built. Meetings have no type yet: they are general meetings.
- **The 10 meetings a year** (February to November) is a setting in code (`backend/app/modules/attendance/rates.py`). Only Present counts as attended; Excused and Absent are shown beside it; a meeting without a register is not an absence.
- **A register can save at most 500 members at once.** More than that needs the save split into batches.
- **Security review (ADM-011):** no critical or high findings. Fixed before merge: a saved status can change only through an adjustment row (the database applies it itself and refuses a bare status update), a meeting someone is marked at cannot be moved, cancelled, brought back or changed in the database, the meeting edit audit entry names the fields that changed (never their contents), the meeting read audit entry holds a count instead of every member id, and two registers saved at the same moment give a clear conflict. Accepted: the application's database role owns the tables and so could disable the triggers (dues has the same exposure; use a non-owner role when the server is set up), and the member search word appears in the page address like on the Members page.

## Dues: follow-ups (ADM-010)

- **The member's own "My dues" page** (the member sees their Superfund balance, dues paid and owed) needs a member linked to their sign-in account: after invitations (MEM-006). The officer-side answer is already shaped for it.
- **Bulk Excel/CSV import** (staging, preview, commit) and **reports and exports** are still to build. When existing members are bulk-loaded, mark their Registration and Superfund as paid (the owner will check with the Treasurer whether everyone is up to date on the Superfund).
- **Members who were approved before dues existed** (the migration backfilled them) have no Registration or Superfund obligation, which counts them as paid, and no dues until "Add Dues for the Year" is run.
- **Rates live in code** (`backend/app/modules/dues/rates.py`: $50 registration, $100 Superfund, $100 or $150 a year, with a $8.33 / $8.37 monthly split for single members). Each obligation keeps the amount it was created with. Add an edit screen only if the committee wants one.
- **If a member's marital status changes** after a year's dues were created, that year keeps the old rate; an adjustment is not built yet (a reversal-style correction record would be the way).
- **The payment taken in the approval step counts at once** (owner decision: no second approval there); every payment recorded afterwards needs a different officer. Revisit if the committee wants a second look at the $50 as well.
- Payments are only recorded: nothing is charged online, no receipts or reminders are sent (email waits for MEM-006).

- **Security review (ADM-010):** no critical findings. Fixed before merge: money entered in the approval step is capped (dues paid then cannot exceed the dues owed for the joining year; the Superfund cannot exceed $100), the backup flag is recorded on that payment, a rejection reason no longer overwrites why a reversal was asked for, the Registration and Superfund caps are checked again at approval and entries for one member are locked, the database itself now refuses to delete or change dues records (triggers) and refuses a payment approved by the person who entered it, "owes something" looks at each charge on its own and dues paid ahead are shown as credit apart from the Superfund, a year can only be added for this year or next, and references are one plain line. Open:
  - **Money in the approval step counts without a second officer** (owner decision, 2026-12-23: no second approval there). **Owner decision, 2026-12-29: dues taken there have no cap** (members pay once or in round batches; what is more than this year's dues is shown as credit and covers later years), so one officer alone can record up to $10,000 of dues (the request's own limit) plus the $50 and up to $100 Superfund without a second officer. Every such payment is audited and flagged as taken at approval. If the committee wants the optional Superfund and dues amounts entered at approval to be Pending like later payments, make that a separate Pending payment.
  - A year of dues added by mistake cannot be undone (nothing is edited or deleted). Add an obligation-adjustment record with a second officer's approval if it is ever needed.
  - No rate limit on the dues routes (they need the second step and a Treasurer, Financial Secretary, President or Vice President).

## Members: follow-ups (MEM-007)

- **Members who joined before the platform (needs the owner's decision):** only people approved through the platform get a member record and number (`IU-2026-0001`). The Union's existing members are not in the system. Decision (owner, 2026-12-22): existing members will be loaded by a **bulk import** of the current list when the time comes (an officer-run import, keeping each person's existing member number if they have one; the database accepts a supplied number and the counter continues after the highest). Not built yet. Check whether the existing numbers fit the `IU-2026-0001` format before loading them.
- Editing a member's name, phone, email or birthday, addresses, the member directory, and board positions are still to do.
- A member's sign-in account (`auth_user_id`) is set when invitations (MEM-006) are built.
- **Security review (MEM-007), no critical or high findings.** Fixed before merge: the required reason is now kept (officer-only history, not the audit log), search words are kept out of the Nginx and API access logs, member numbers no longer break past 9,999, a rejected application's member cannot be reactivated, and list depth is capped. Open, accepted:
  - The "own record" check compares the officer's sign-in email with the member's email, so an officer whose sign-in email differs from the one on their own application can change their own record. Make `auth_user_id` the main check when invitations link accounts (MEM-006).
  - Anyone holding `EXECUTIVE` (the President and Vice President) can change status and marital status as a flagged backup, as the owner agreed; marital status is data entry, so revisit if the committee objects.
  - A rejected person who re-applies with the same email and is approved gets a second member row (the old one stays inactive).
  - Search is a plain contains-match; add a trigram index if the member list grows large.

## Audit Log viewer: security review follow-ups (ADM-008)

No critical, high or medium findings. Fixed before merge: out-of-range days and pages no longer cause a server error or look like a sign-out. Open, accepted for now:

- **Before the log grows (low):** filters on action and actor have no index, the list of actions is a full scan, every page counts all rows, and deep offsets get slow. Add indexes on `(action, occurred_at)`, `(actor_id, occurred_at)` and `target_id`, serve the action list from a fixed list, and consider paging by `(occurred_at, id)`. The log grows quickly because list views of applications and messages each add an entry.
- Reading the log is not audited (owner decision). The reviewer suggests at least a log line without personal data per read; add one if the committee wants a trace of who looked.
- Role changes made from the command line store a free-text reason. Tell operators not to put personal details in `--reason` (add to the runbook).
- Entries from the command line show as "Command line"; the audit viewer does not yet flag them specially (AUTH-001 note: the database sets only the time, so an entry can name any actor).

## Contact Messages: security review follow-ups (ADM-007)

No critical, high or medium findings. Open, accepted for now:

- The message page opens a message (a POST made by the web server while the page is drawn), so a signed-in Secretary who follows a link to `/admin/messages/<id>` marks it read and adds a "read" entry under their name. The attacker would need the message's random id, which only people who can see the list have. If it matters, make the page a plain read and mark read from a button or a server action, or refuse `Sec-Fetch-Site: cross-site` in `proxy.ts`.
- The admin message endpoints have no rate limit of their own (they need the permission and the second step; each list request writes an audit entry). Rely on the Nginx limits, or add one.
- Server Actions depend on Next.js comparing the request's Origin with Host, so Nginx must forward the real `Host` (check this in the server setup, FND-008).
- Archiving and restoring may move a message between any two statuses; nothing is deleted.

## Contact form: security review follow-ups (PUB-007)

Fixed before merge: the trap field is no longer named like a real field (autofill), an over-long email after lower-casing now returns 422, simultaneous requests cannot overrun the limits (advisory lock), and the body limit counts bytes (40 kB). Open:

- **Before UAT is public (medium):** anyone can fill the overall hourly cap (100) with random email addresses and make every real visitor see "try again later". The Nginx limit (6 a minute per address, 40 kB bodies) now slows one address; it still needs the Cloudflare real-IP setup to work behind Cloudflare, and a spread-out attack from many addresses can still reach the cap.
- Someone can use a victim's email address to make that person's messages be dropped for an hour (3 per hour per address), and a dropped request is slightly faster than a stored one. Accepted for now. When email arrives, consider keeping over-limit messages with a "throttled" status.
- When the email notification and admin inbox tasks land: build mail with the standard `email` package default policy (it rejects line breaks in headers) and use the address only as a header value; broaden the character check to Unicode control, line and paragraph separators and bidirectional overrides; show messages only as plain text in React; guard any CSV export against formula injection.
- Consider an explicit `REVOKE ALL` on the `app` tables from the Supabase `anon` and `authenticated` roles, as a second layer beside not exposing the schema. It applies to every table, so do it once when the Supabase project exists.

## Sign-in and roles (AUTH-001 backend, follow-ups)

- **Ratify the permission map (ADR-013).** The executive committee confirms it matches the constitution and bylaws before officers use it with real data. Also name who sees applications in the privacy notice (`frontend/src/content/join.ts`, then bump `PRIVACY_NOTICE_VERSION`).
- **Grant alerts** to the President and Vice President need the email provider. Until then grants are visible only in the audit log.
- **Audit log:** a periodic export to a place the database roles cannot write, a retention period (suggested: at least a year), and the viewer (ADM-010). Today it is read in the database with the migration role.
- **Lost authenticator procedure** and the written break-glass steps move into the runbook with AUTH-002.
- **Enter-and-approve checks** (`approver != creator`, and the President or Vice President as a flagged backup) are built with the dues and membership approval tasks. They need `created_by` on those records.
- **Audit entry when sensitive records are read or exported** (President and Vice President read everything).
- **Enforce no self-grant and second-Super-Admin confirmation** in the role screens (ADM-009). The command-line step cannot know who runs it.
- **Officer terms and office titles** (start and end dates, who holds which office) arrive with ADM-009; until then the handover checklist in `docs/runbooks/supabase-auth.md` applies.
- **Supabase sees one client address** for all sign-ins. Check whether the project can rate-limit on a forwarded client address and send it; otherwise raise the Auth rate limits (see the auth runbook). A session refresh that fails with 429 makes the library delete the session, so heavy load could sign real people out.
- **Cloudflare keeps full URLs in its logs**, including the invitation token. Decide a log-retention period and who may read them (FND-008).
- **The proxy checks the session on every page load** for people who hold one. Fine at this size; if it becomes a cost, check only on routes that need it and refresh on a timer.
- **Test the invitation flow end to end (deferred by the owner, 2026-12-19).** Needs custom SMTP so the Supabase invite and reset email templates can be edited; the owner will set up Brevo when the email provider is taken up (record it in a short ADR). Then: change both templates (see `docs/runbooks/supabase-auth.md`), invite a test user, check **Accept Invitation** leads to the password page, and test a reset link too. Until then test sign-in with **Add user > Create new user**. Required before real officers are invited.
- **Second step (AUTH-002) follow-ups:** tell the officer by email when an authenticator is added or removed (needs the email provider); record those events in our audit log (today only Supabase's own logs have them); passkeys; inactivity time-outs; and consider having FastAPI, not only the runbook, refuse to treat a role as usable until enrolment was confirmed.
- **No per-account limit on code guesses that we control.** Supabase can be called directly with the publishable key, so a limit in our app would not stop someone who has the password; it rests on Supabase's own rate limits, which may be shared by everyone behind the server's address. Before public use, check **Authentication > Rate Limits** and record which limits are per account; consider alerts on repeated failures.
- **A newly approved member cannot sign in, and nobody can reset a password (owner, 2026-12-29). Needed before any real member is invited.** Approving an application makes the member record but no sign-in account, and nothing yet lets a person set a first password or recover a forgotten one. Two pieces, both waiting for the Union's email domain and Brevo (custom SMTP in Supabase, then the invite and reset templates in `docs/runbooks/supabase-auth.md`):
  1. **First password: MEM-006 invitation and activation.** On approval, send the Supabase invitation; accepting it opens the set-password page (built: `/auth/callback` and `/auth/set-password`) and, in the same transaction, sets `members.auth_user_id` and grants MEMBER (what `python -m app.link_member` does by hand today). It must also stop an invited person's application being rejected.
  2. **"Forgot your password?" on `/login`:** a link to a new `/forgot-password` page where the person enters their email and Supabase sends a reset link (`resetPasswordForEmail`, type `recovery`, which the callback and set-password page already accept). Same answer whether or not the address exists (no account guessing), Nginx and Supabase rate limits, and the sign-in page's current wording ("Forgot your password... contact a Union officer") replaced. Officers use it too; someone with an authenticator is asked for its code before the new password, as the set-password page already does.
  - **Until then:** create the account by hand (Supabase dashboard, Authentication, Users, Add user, Create new user, with auto-confirm), tell the person their password in person, and link it with `app.link_member` on a local database (UAT and production have no such path yet).
- **Session lifetime and "sign out everywhere".** Supabase's defaults apply (about an hour for the access token, refreshed on use). Decide inactivity timeouts, and whether revoking a role should also end the person's sessions.
- **Header does not show who is signed in** (it would make every public page per-request). A small signed-in indicator can come with the admin page, which is per-request anyway.
- **Security headers (CSP, frame and referrer policy) for the sign-in pages** belong with the FND-008 headers work; the invitation page already sends `Referrer-Policy: no-referrer` through metadata.
- **Browser tests cannot sign in** (no test Supabase project). A signed-in flow could run against a local Supabase stack later; today it is the manual check in the auth runbook.
- **Reviewer's low-priority notes (AUTH-001):** the key-list fetch follows no redirects but its timeout applies per network operation, not to the whole fetch; the application's database role can still write an audit entry naming any actor id (the database sets only the time), so the audit viewer (ADM-010) should flag entries from the command line.
- **Request ids** are not generated yet, so `audit_logs.request_id` stays empty. Add them with the request-logging plan.
- **Hide "Join Us" and new-membership links in page bodies for signed-in people (owner request, 2026-12-30).** ADM-014 hides Login, Membership and Join Us in the site header once someone is signed in. The same should apply inside the pages: the Join Us and new-membership calls to action in the Home page, the Membership page's apply button (`/membership`), the footer's Membership link, and the join prompt on the sign-in page. Reuse the header's session-cookie check, and keep the visitor view unchanged. The check only decides what to show; the Join form still works for anyone who opens `/join`, because a signed-in person might apply on someone else's behalf, so decide whether `/join` itself should send a signed-in member to `/member`. Home is already served per request; the Membership page and footer would become per-request too.
- **Go-live check: one account, roles added and removed (owner question, 2026-12-30).** Each person has one account; an officer's office roles sit on top of the Member role, and ending a tenure removes only the office role (the person keeps their login, membership, dues and attendance, and no longer needs the authenticator step). Before real officers are set up, run one full cycle on UAT with two officers: give a test member an office role (second officer confirms), then remove it, and check that (1) a session already open loses admin access at once, (2) the API answers 403 on admin addresses afterwards, (3) the person can still sign in and use `/member` with only email and password, and (4) both changes appear in the audit log. Roles are read on every request, so (1) should hold, but it has not been tested while a session is open.

## Before any write endpoint or sign-in

- `image_path` must be a validated relative storage key; pages must not use it verbatim.
- Set `Cache-Control`: short public caching for public data, `private, no-store` otherwise.
- Decide whether to add row-level security as a second layer on `app` tables.

## Tooling (low priority)

- The form endpoints refuse bodies without a Content-Length header (chunked uploads). Nginx forwards the header for normal requests; the smoke test and the browser tests confirm it.
- Vitest fails every file with "failed to find the current suite" when it is started from a path with a lower-case drive letter (`c:\...`): it loads twice. Start it from `C:\...` (in Git Bash: `cd "C:/Development/IgboUnionWebApp2/frontend"`). The editor terminal can start in the lower-case form.
- ESLint 9 is out of support; move to 10 when the Next.js lint plugins support it.
- TypeScript is held at 6.0 until lint tooling supports 7.
- Starlette's test client prefers `httpx2` over `httpx`.
- Set branch protection on `main` and `uat`, if not already done.
