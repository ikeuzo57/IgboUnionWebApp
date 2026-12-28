# IMG-001 plan and questions: the secure image pipeline

Status: built; the owner's check with the real bucket is pending (see OWNER ANSWERS). Works together with the ticket `IMG-001-secure-image-pipeline.md`
(Blueprint v3.6 section 33, `docs/architecture/image-management.md`, ADR-008). Retention for
unattached images is settled by the owner: **30 days**.

## ROLE
Backend implementation agent (database, fastapi, testing and security-review skills). Security
review is mandatory: this is the upload path for every picture on the platform.

## TASK
**Goal:** one central, reusable image module in FastAPI. An authorised editor uploads a photo; it is
checked, cleaned, re-encoded and turned into a private master plus the sizes its purpose needs, all
kept private; the caller gets back ready metadata. Nothing is published, attached to a page or shown
here. Events, sponsors and the gallery keep working exactly as they do today.

## WHAT EXISTS NOW (so we reuse, not duplicate)
- `app/images.py` cleans one picture (type judged by contents, orientation fixed, metadata gone,
  re-encoded, at most 1600 px on the long side, small copy of 480 px for gallery), 5 MB limit,
  at most two decodes at once.
- `app/storage.py` uploads and deletes in Supabase Storage with the secret key (no download yet).
- `media_assets` holds `storage_key`, `thumb_key`, `mime_type`, `size_bytes`, `alt_text`; gallery
  photos, event pictures and sponsor logos each use their own public bucket.

## SCOPE (proposed)
1. **Migration 0018:** extend `media_assets` (actual width and height, checksum, purpose, uploader,
   status pending / ready / failed / archived, decorative flag, focal point x and y between 0 and 1,
   archived time); new `media_variants` (asset, format, width, height, bytes, private key,
   public key left empty until IMG-003; unique per asset, format and width); an idempotency table
   (who, operation, key, a fingerprint of the request, the asset). Existing rows stay valid.
2. **Processing service:** a new function beside the old ones: decode once, never enlarge, make the
   widths its purpose needs (only widths at or below the source), WebP quality 82, keep
   transparency, plus a private master. Limits as the Blueprint says: 12 MiB, 24 megapixels,
   longest side 8192, single frame JPEG, PNG or WebP only. **One processing slot at a time** (a setting, `MEDIA_PROCESSING_SLOTS`, default 1); when
   busy it waits about 10 seconds, then answers 503 with Retry-After.
3. **Private storage:** a private bucket `media-staging` (the adapter gains a download). Keys are
   random and versioned; file names never appear.
4. **API** under `/api/v1/media/images`: upload (never publishes), read manifest, stream one
   variant (private, `no-store`), edit alt text, decorative flag and focal point, archive or delete
   an unused image (409 if something uses it).
5. **Cleanup command:** removes images attached to nothing for 30 days, with their files, dry-run by
   default and only deleting with `--confirm`. Audited.
6. **Audit** of upload, edit and delete with ids and fixed words only. **Tests, OpenAPI,
   benchmark script** run in a container limited to 1 CPU and 2 GB (time, peak memory, throughput).
7. **Not in IMG-001:** pages, the focal-point picker and responsive components (IMG-002); attaching,
   publishing, replacing and moving events, sponsors and the gallery onto it (IMG-003); bulk import.

## OWNER ANSWERS (2026-12-27)
1. **Who uploads:** Secretary and Content Manager (`content.manage`) for site pictures (hero, events,
   gallery, sponsors, board portraits). A member uploads their own avatar once linked to a sign-in;
   an officer can upload an avatar for anyone. Agreed.
2. **Alt text:** optional at upload, required (or the decorative flag) before publishing (IMG-003).
3. **Size limit:** build to 12 MiB; change nothing in Nginx or the current uploaders until a page
   uses the new endpoint.
4. **Format:** WebP for every size and for the private master (transparency kept); no JPEG fallback.
5. **When busy:** the owner asked whether threads would help. They would not on 1 vCPU / 2 GB (CPU
   is the limit, and several large decodes risk memory). The number of processing slots is a setting
   (`MEDIA_PROCESSING_SLOTS`, default 1); a caller waits about 10 seconds for a slot, then gets 503
   with Retry-After. The benchmark decides whether 1 stays right. The old gallery and event limiter
   (two at once) stays until IMG-003 merges the two.
6. **Retry key:** required on uploads.
7. **Capacity proof: option C.** Benchmark now inside a Docker container limited to 1 CPU and 2 GB
   of memory (the planned Droplet's size), and check the limits against those numbers. No launch
   blocker is carried for this; a check on the real server can be added later as a confirmation.
8. **Existing pictures:** events, sponsors and the gallery stay on their current buckets and code
   until IMG-003 moves them one at a time, each with the owner's go-ahead.
9. **Private bucket:** the owner creates `media-staging` (private) in the UAT Supabase project when
   the time comes; tests use a fake.

## CONSTRAINTS
- FastAPI is the only writer; the secret key stays in FastAPI. No bytes in the database. No remote
  image fetching. Pages and answers for officers are never cached.
- Object-level authorisation on every read and change (the uploader or an officer with the
  permission); not-found rather than forbidden where it avoids leaking that an image exists.
- No new dependency (Pillow 13.0.0 is already pinned). No new paid service. No production work.

## ACCEPTANCE CRITERIA
- [ ] A valid photo is re-encoded with orientation fixed, no location or camera data, nothing
      enlarged, a private master and the right sizes, and is ready; the original bytes are not kept.
- [ ] Corrupt, mismatched, animated, SVG, oversized or too-many-pixel files are refused with a
      bounded error and leave nothing usable behind.
- [ ] A second upload with the same retry key returns the first result; the same key with a
      different file is refused (409).
- [ ] If storage fails half-way, no half-made asset is left ready; the files already written are removed.
- [ ] Only authorised people can upload, read, stream or change; private streaming is `no-store`.
- [ ] Deleting an image that something uses is refused (409).
- [ ] The cleanup command lists (dry-run) and removes only images unattached for 30 days.
- [ ] Migration up and down; OpenAPI and frontend contract updated; all tests, lint and types pass.
- [ ] Benchmark recorded inside a container limited to 1 CPU and 2 GB (time, peak memory, throughput,
      with a 12 MiB / 24 megapixel photo), and the limits and slot count confirmed against it.

## VALIDATION
- [ ] lint and type checks
- [ ] unit and integration tests, including limits, bad files, retries, storage failure, access and the migration
- [ ] smoke test in the isolated Docker stack
- [ ] benchmark in a 1 CPU / 2 GB container
- [ ] security review
