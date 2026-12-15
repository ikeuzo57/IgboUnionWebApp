# Backlog

Known follow-ups, none of which blocks feature development. Each names the task that must finish it. Move an item into a task file when that task starts, and delete it here when done.

## Before UAT is public (infrastructure task, FND-008)

- Rate-limit public `/api/v1/` endpoints, restrict `/api/v1/health/ready`, and set a database statement timeout.
- Run migrations with a separate database role; limit the API role to data access on `app`.
- Confirm `app` is not in the Supabase Data API's exposed schemas.
- Choose the Supabase connection mode and TLS settings.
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
- PUB-006 Membership: built with a single membership and no prices. The owner confirmed there are no membership types or age brackets; the dues amount (and whether to show it) is still to be confirmed. The Join button stays inactive until MEM-002. The "Receive newsletters and updates" benefit is omitted while newsletters are deferred. Banner photo still to be supplied.
- PUB-007 Contact: built with the form only. The owner still supplies the real address, email, phone and office hours (set them in `frontend/src/content/contact.ts`; the details column and a static map then get added). Still needed: email notification through Brevo (until then nobody is told a message arrived; messages sit in `app.contact_messages`), an admin inbox, and a retention period for stored messages (proposed 12 months, not enforced).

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

Open decisions: log retention period, who can read the audit log, and whether the
Contact inbox needs a "read by" record.

## Contact form: security review follow-ups (PUB-007)

Fixed before merge: the trap field is no longer named like a real field (autofill), an over-long email after lower-casing now returns 422, simultaneous requests cannot overrun the limits (advisory lock), and the body limit counts bytes (40 kB). Open:

- **Before UAT is public (medium):** anyone can fill the overall hourly cap (100) with random email addresses and make every real visitor see "try again later". Add an Nginx `limit_req` for `/api/v1/contact` and `client_max_body_size 40k` for that location. Behind Cloudflare, Nginx must use `set_real_ip_from` (Cloudflare ranges) and `real_ip_header CF-Connecting-IP`, or one address limits everyone.
- Someone can use a victim's email address to make that person's messages be dropped for an hour (3 per hour per address), and a dropped request is slightly faster than a stored one. Accepted for now. When email arrives, consider keeping over-limit messages with a "throttled" status.
- When the email notification and admin inbox tasks land: build mail with the standard `email` package default policy (it rejects line breaks in headers) and use the address only as a header value; broaden the character check to Unicode control, line and paragraph separators and bidirectional overrides; show messages only as plain text in React; guard any CSV export against formula injection.
- Consider an explicit `REVOKE ALL` on the `app` tables from the Supabase `anon` and `authenticated` roles, as a second layer beside not exposing the schema. It applies to every table, so do it once when the Supabase project exists.

## Before any write endpoint or sign-in

- `image_path` must be a validated relative storage key; pages must not use it verbatim.
- Set `Cache-Control`: short public caching for public data, `private, no-store` otherwise.
- Decide whether to add row-level security as a second layer on `app` tables.

## Tooling (low priority)

- Add `client_max_body_size` and a request-rate limit for `/api/v1/contact` in Nginx (second layer behind the app's own limits); do it in the infrastructure task.
- The Contact endpoint refuses bodies without a Content-Length header (chunked uploads); check that Nginx forwards the header, which it does by default.
- Vitest sometimes fails every file with "failed to find the current suite" on the first run after files change; running it again passes. Cause not found yet.
- ESLint 9 is out of support; move to 10 when the Next.js lint plugins support it.
- TypeScript is held at 6.0 until lint tooling supports 7.
- Starlette's test client prefers `httpx2` over `httpx`.
- Set branch protection on `main` and `uat`, if not already done.
