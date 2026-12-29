# PROJECT_STATE.md

## Current Phase

Phase 1 --- Foundation

## Completed

-   FND-001 repository bootstrap: merged to `uat` and `main`; both CI workflows passed
-   FND-005 database and migration baseline: merged to `uat` and `main`; CI passed
-   PUB-001 PR A, events data and API: merged to `uat` and `main`
-   PUB-001 PR B, events pages: merged to `uat` (PR #9)
-   PUB-002 Home page and `GET /api/v1/stats`: merged to `uat` and `main` (PR #11)
-   Approved Blueprint (v3.5) and proposal (v13)
-   Approved UI prototype
-   Frontend changed to Next.js (ADR-011); hosting changed to Docker containers behind Nginx on one DigitalOcean Droplet, Cloudflare DNS/CDN/TLS only (ADR-004/005/011 amended)
-   Governance kit reconciled; source documents in `docs/blueprint/` and `docs/ui-reference/`

## In Progress

-   PUB-003 About Us: merged to `uat` (PR #14)
-   PUB-004 Gallery: merged to `uat` (PR #15); adds `app.media_assets`, `app.galleries`, `app.gallery_items` (migration 0004) and `GET /api/v1/galleries`
-   PUB-006 Membership information: merged to `uat` (PR #20); a single membership, no prices
-   PUB-007 Contact (branch `feature/pub-007-contact`, stacked on PUB-006): built; adds `app.contact_messages` (migration 0005) and `POST /api/v1/contact` (honeypot, per-email and overall hourly limits, 16 kB body limit, no IP stored)
-   MEM-001/002 membership application (branch `feature/mem-001-002-application`, stacked on PUB-007): built; adds `app.new_membership` (migration 0006), `POST /api/v1/new_membership` and the `/join` form behind Join Us and Join Now. Stores first and last name, email, phone, date of birth (18+ enforced on the server), how they heard and when the privacy notice was accepted; no address, IP or payment data. Nothing reads or approves applications yet (MEM-003 onwards, needs the Supabase UAT project)
-   Deferred to v2 (owner decision): PUB-005 Newsletters, with the footer subscribe form; their header, footer and stats entries are hidden

## Next

0.  Live counts replace each `site_stats` placeholder as the members, newsletters, programs and sponsors modules land; real sponsors in PUB-008.

1.  Set branch protection on `main` and `uat` if not already done. Feature PRs go into `uat`, then `uat` -> `main`.
2.  Supabase UAT project (FND-004): created and verified on 2026-12-17 (Free plan, us-east-1; migrations at 0006; `check-uat.sh` passes). A second officer is an Administrator on the Supabase organization (confirmed 2026-12-17). The API role can no longer edit `app.alembic_version` (revoke applied and verified 2026-12-17). Remaining: CI for `feature/fnd-004-supabase-uat`.
2b. Authentication: AUTH-001 (sign-in and roles) and AUTH-002 (authenticator-app second step: enrol, code at sign-in, backup and removal on `/account`) are merged to `uat` and `main`; the owner checked setup and sign-in with a real app. Not yet checked by hand: adding and removing a backup authenticator. Still to do on UAT, each with the owner's go-ahead: migration 0007, the containers' `SUPABASE_*` settings (needs the server), and the first Super Admin. Invitation emails wait for custom SMTP (backlog).
2c. MEM-003 to MEM-005 (officers list, read, approve and reject applications at `/admin/applications`; migration 0008) is merged to `uat` and `main`; the owner confirmed the Admin Portal works locally (approve and reject not separately confirmed). Server setup and invitations (MEM-006) are on hold (owner, 2026-12-19).
2d. Admin pages merged to `uat` and `main`: ADM-006 events, ADM-006b event pictures (the owner's check with real storage is still to do), PUB-008 featured businesses and sponsors, PUB-008b sponsor logos (needs migrations 0009 and 0010 and a public `sponsor-logos` bucket), ADM-007 Contact Messages inbox (migration 0011; Secretary, President and Vice President hold `messages.manage`), ADM-008 Audit Logs viewer (Tech and the President as second Super Admin), MEM-002b application fields (migration 0012: marital status, birthday as month and day, "18 or older" confirmation; the year of birth is no longer stored). MEM-007 Members (migration 0013; member created at approval, numbers like IU-2026-0001) and ADM-010 Dues (migration 0014; $50 registration taken at approval, optional Superfund and dues, yearly balances with carry-forward, a second officer approves later payments and reversals; approving an application now requires the payment body). ADM-011 Attendance (migration 0015; meetings and registers with Present, Excused and Absent, corrections that keep history, yearly count as attended out of 10; the Secretary writes, the President and Vice President read). ADM-012 Gallery management (migration 0016; the Secretary and Content Manager create, edit, publish and unpublish albums and upload photos, each with a small 480 px copy for the grid; up to 100 photos per album; the owner's check with the real `gallery-photos` bucket is still to do). Image management: Blueprint v3.6 adds a central image module; the architecture doc (`docs/architecture/image-management.md`) and the ADR-008 update are merged; members may upload their own avatar, no consent rule for board and event photos, retention for unattached images is 30 days (owner confirmed). ADM-009 User Roles (migration 0017; the Tech asks for a grant, revoke or hand over and a different Role Confirmer, the President or Vice President, confirms it; nobody decides a change that involves them, at least two people who can confirm remain, requests lapse after 7 days; needs officers who can sign in, so it is nearly empty until invitations exist; the owner's check with real accounts is still to do). IMG-001 secure image pipeline (backend only; migration 0018; no page uses it yet): JPEG, PNG and WebP up to 12 MiB, decoded once and rewritten as WebP with location and camera data removed, a master plus sizes per purpose (hero, event, gallery, board, avatar, sponsor), kept in a private `media-staging` bucket; retry keys, per-person upload limits, audit, one processing slot (a 24 MP photo takes about 6 s and 290 MB on 1 CPU and 2 GB), cleanup command `python -m app.media_cleanup` (dry run unless `--confirm`; unfinished uploads after 1 hour, unused pictures after 30 days). The owner checked real UAT storage with `scripts/check_storage.py` (upload, private download, delete: passed). Still needed before any page uploads: an Nginx location for 12 MB bodies with a per-person rate limit, and a private `media-staging` bucket in the production project. IMG-002 Images page (merged; no migration): an Images page in the admin menu (Secretary and Content Manager upload, edit and delete; the President, Vice President and other view-all officers only look), upload with a progress bar and retry key through one new Next.js route (up to 12 MiB, signed-in check before the body is read, two uploads at once), a picture page with the focal-point picker, description or decorative, every size and delete (refused while a picture is in use), a ResponsiveImage part (right size per screen, frame shape kept, crop around the focal point) and a new list endpoint `GET /api/v1/media/images` (members' avatars hidden from content officers). Security review: no critical or high findings; the medium and low ones were fixed. Not verified: a real upload through the page with a signed-in officer (steps are in `build_instruction.md`, Try the Images page) and browser screenshots. Still needed before live use: a dedicated Nginx location `= /admin/images/upload` (about 12.1 MB, per-person limit_req and limit_conn, proxy_read_timeout over 60 s). Public pages still use the old uploaders. IMG-003 event pictures (merged; migration 0019 adds `events.image_asset_id`): an event uses a picture from the Images library (upload a new one or choose an existing one on the event page; a new draft gets its picture after the first save). Publishing the event copies every size of the picture except the master to the public `media-public` bucket under random names; cancelling, replacing or removing the picture takes the copies away unless another published event still uses it; `python -m app.media_cleanup` also removes copies an interrupted unpublish left. A published event needs its picture described (or marked decorative), and a published picture keeps its description. Public pages (Home, events list, event page) use ResponsiveImage, so each frame loads a suitable size: the owner confirmed pictures save and display and the blur on event pictures is fixed. Older event pictures keep working until a new one is chosen; the old event upload route is removed. Audit entries `media.publish`, `media.unpublish` (lists the public file names) and `media.unpublish_incomplete`. Security review: no critical or high findings; medium ones fixed (failed takedowns audited and retried, asset lock against a publish/withdraw race, no database transaction held during file copies). Needs a public `media-public` bucket in every project (the owner created it in UAT; production still needs it, and `media-staging`). Still open: gallery photos (IMG-003c) still use the old one-file uploader and public bucket, so they can still look soft; the Nginx upload location from IMG-002; UAT load, backup and restore evidence (waits for server setup); low risks in the backlog (a connection lost right after a publish commit, an old-style event file stays public after cancel). IMG-003b sponsor logos (merged; migration 0020 adds `sponsors.logo_asset_id`): a sponsor uses a logo from the Images library (upload a new one or choose an existing one on the sponsor page; a new sponsor gets its logo after the first save). The logo is shown whole in its Home card and never cropped. Publishing the sponsor copies every size except the master to the public `media-public` bucket; hiding the sponsor, or removing or replacing the logo, takes the copies away unless another published sponsor still uses it. Owner decisions: no description needed (Home uses "<name> logo"), copies exist while the sponsor is published even outside its first and last day shown, SVG logos stay refused (ask for a PNG), library says 640 pixels wide or more for logos, a plain permission reminder with no signed consent, same people who edit sponsors can attach and publish. Old logos keep working until a new one is chosen; the old sponsor logo upload route is removed. Security review: no critical, high or medium findings; the low ones were fixed (fixed lock order when changing a picture, a logo deleted mid-change is "not found", publish rechecks the logo, the audit names the logo replaced) or listed in the backlog (a slow publish can show "nothing was changed" because Next.js waits 8 s; Nginx 6 MB allowance for sponsors and events can be trimmed). Also: the body-tag hydration warning caused by browser extensions such as Grammarly is silenced in the root layout. Not yet verified: a real publish with a signed-in officer and real storage, and Home screenshots with a real logo. Next, in order: IMG-003c gallery, bulk Excel insert of past attendance (ADM-011b), bulk photo import (ADM-012b); the member's own My dues page after MEM-006; bulk import of existing members later.
3.  Infrastructure task: DigitalOcean setup/deploy/rollback scripts, GHCR, UAT deploy workflow, Nginx TLS and forwarded-header trust (needs Droplet spend approval).
4.  Export prototype screens to `docs/ui-reference/` as visual baselines.
5.  Deploy PUB-001 to UAT in the infrastructure task.

## Follow-ups

Itemised in [docs/BACKLOG.md](docs/BACKLOG.md), each with the task that must finish it. None blocks feature development; the "Before UAT is public" group blocks the infrastructure task's go-live.

## Accepted Decisions

-   Modular monolith first
-   Next.js / React frontend
-   FastAPI backend
-   Supabase Auth/PostgreSQL/Storage
-   DigitalOcean hosting (Next.js and FastAPI)
-   Python 3.14 (ADR-012)
-   Cloudflare DNS/CDN/TLS only
-   UAT = `staging.<domain>` on the same Droplet as production, deployed from the `uat` branch; production deploys from `main` with manual approval
-   Nginx + Docker Compose; images in GHCR
-   Application tables live in the `app` schema; PostgreSQL 17 locally and in CI; synchronous SQLAlchemy
-   Approved prototype is UI source of truth for layout and content; colours come from the official logo (ADR-006 amendment, 2026-12-11)
-   Human approval for production
-   Membership application emails are not verified separately: the Supabase invitation (MEM-006) is the check (owner decision, 2026-12-14); see docs/BACKLOG.md
-   Nginx limits the public forms to 6 requests a minute per address (burst 5) and 40 kB bodies, and the rest of `/api/v1/` to 20 a second; real client address handling still needed behind Cloudflare

## Open Decisions

-   Membership number format
-   Final role-to-permission matrix
-   Member directory privacy defaults
-   Dues amount and rules (membership has a single type, no age brackets: owner decision)
-   Approved news-source list
-   Production domain/subdomain names
-   Supabase JWT signing (JWKS) and MFA (aal2) enforcement in FastAPI
