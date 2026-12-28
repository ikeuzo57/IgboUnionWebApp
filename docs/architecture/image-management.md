# Image management architecture

**Status:** Draft for owner review. Source: Blueprint v3.6 section 33, ADR-008 (updated), IMG-001/002/003.

## Purpose
One central media module for every picture on the platform. Features
(events, sponsors, gallery, board, members, adverts, home hero) never process
or store images themselves. They attach an image by id to their own record.

## Flow
Next.js (pick, preview, focal point, alt text) -> FastAPI (authorize, validate,
process) -> Pillow service -> Supabase Storage (private masters and variants)
-> PostgreSQL (`media_assets`, `media_variants`, ownership, audit) ->
publish step copies the approved variants to the public bucket -> Next.js
responsive image components (srcset) render them.

FastAPI is the only writer. Next.js never holds the service key.

## Slots (targets, to be confirmed by UAT measurement)
| Slot | Size | Weight |
|---|---|---|
| Home hero | 2560x1024 | 200-500 KB |
| Programs and events | 1280x720 | 100-250 KB |
| Gallery | 1600x1200 (+480 px grid copy) | 150-350 KB |
| Board members | 800x800 | 50-150 KB |
| Member profile | 400x400 | 30-80 KB |
| Business adverts | 1200x400 | 80-200 KB |

Each slot has a width ladder, WebP quality about 82, no upscaling, and a focal
point used for cropping.

## Processing rules
- Accept single-frame JPEG, PNG, WebP only. Limits: 12 MiB, 24 MP, 8192 px.
- Verify the real format from the bytes, not the name or declared type.
- Fix orientation, strip all metadata (EXIF, GPS), re-encode. Original bytes are never served.
- One processing job at a time on the 2 GB / 1 vCPU Droplet. When busy, answer "try again", never queue without limit.
- Retry keys (idempotency) so a repeated upload creates one asset.
- Alt text, or an explicit "decorative" flag, is required before publishing.

## Storage and access
- Masters and variants stay private until published. Drafts are never public.
- Publishing copies chosen variants to the public bucket with long cache lifetimes and unique file names.
- Private previews stream through the same origin with `no-store`.
- Unpublish or replace removes the public copies.

## Authorization
- Content write: `content.manage` (Secretary, Content Manager).
- Members may upload and replace **their own** avatar only (owner decision, 2026-12-27). Object-level check: the asset owner must be the caller's own member record. Avatar size and type limits are the same as everywhere; avatars are shown only where the member profile is shown.
- Every upload, publish, replace and delete is audited with ids only.

## Owner decisions
- Members may upload their own avatar: **yes**.
- Consent for board portraits and event photos: **none required** (owner). Recorded as a policy decision; the module keeps a "remove on request" path (unpublish plus delete) so a person who objects can be honored.
- Retention: owner has none set; proposal below.

## Attached versus published
- **Attached** means a record (draft event, unpublished album, sponsor, member profile) points to the image.
- **Published** means its public copy is live on the site.
- An image can be attached without being published. Such images are kept with their private master and variants so a draft can be finished later.
- Unpublishing only removes the public copies. It deletes nothing.

## Proposed retention (for owner decision)
1. Attached images are kept, whether published or not.
2. An image attached to no record is an orphan: an upload never attached, an image released by a deleted record, or one replaced by a newer image. Orphans, with their masters and variants, are deleted after 30 days by a cleanup command (dry-run first).
3. Deleting a draft album or event releases its images; they become orphans on the same 30-day clock.
4. Replacing an avatar or logo orphans the old one.
5. A removal request from a person is handled at once, not after 30 days.

## Migration of existing pictures
Event pictures, sponsor logos and gallery photos use public buckets with one
cleaned copy. IMG-003 moves them onto `media_variants` one feature at a time,
with a migration that keeps current addresses working until each feature is
switched. No feature is switched without the owner's go-ahead.

## Delivery order
1. IMG-001 pipeline, storage, endpoints, benchmark (no UI).
2. IMG-002 responsive components, focal point.
3. IMG-003 adopt per feature (events, sponsors, gallery, board, avatars, adverts, hero).

## Open items
- Measure processing time and memory on UAT before fixing limits.
- Raise Nginx and Next.js body limits from the current 5-6 MB when the 12 MiB limit goes live.
