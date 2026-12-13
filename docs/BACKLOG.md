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
- PUB-006 Membership: confirm membership categories and prices (open decision: final dues categories/rules); Join button stays inactive until MEM-002.
- PUB-007 Contact: real address, email, phone and office hours; email notification through Brevo; an admin inbox for messages; retention period for stored messages (proposed 12 months, not enforced).

## Meeting minutes and member email (future feature, needs its own task)

Minutes are not newsletters. The Blueprint gives them their own `meeting_minutes` table with a visibility level (public, members, executive-only); newsletters are public by design.

- Upload: an authorized officer uploads the monthly minutes PDF and chooses the visibility. Needs sign-in, roles, Supabase Storage and audit logging, so it follows the auth and Meetings tasks.
- Reading: members open minutes in the member portal after signing in. Executive-only minutes stay hidden from other members.
- Email: send members a notice with a link to the signed-in page, not the PDF attached. Needs an email provider (Brevo), an opt-in and opt-out decision and a send log. Sending cannot be undone, so an officer confirms each send.
- Newsletters are deferred to v2, so nothing here depends on them.
- Decisions needed: who may upload and publish minutes; who sees each visibility level; whether members may opt out of email; retention period for minutes.

## Before any write endpoint or sign-in

- `image_path` must be a validated relative storage key; pages must not use it verbatim.
- Set `Cache-Control`: short public caching for public data, `private, no-store` otherwise.
- Decide whether to add row-level security as a second layer on `app` tables.

## Tooling (low priority)

- ESLint 9 is out of support; move to 10 when the Next.js lint plugins support it.
- TypeScript is held at 6.0 until lint tooling supports 7.
- Starlette's test client prefers `httpx2` over `httpx`.
- Set branch protection on `main` and `uat`, if not already done.
