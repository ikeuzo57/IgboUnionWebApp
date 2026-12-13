# Task PUB-004 --- Gallery

Status: approved by the Principal Engineer; built, awaiting PR.

## ROLE

Full-stack implementation agent (database, fastapi, nextjs and testing skills).

## TASK

**User story:** As a visitor, I want to browse photo albums by category, so that I can see Union activities.

**Goal:** the public Gallery at `/gallery`, reading albums and photos through FastAPI.

## CONTEXT

-   Blueprint v3.5 section 17 and the Media rows of the data model: `media_assets`, `galleries`, `gallery_items`; `GET /galleries`. "Every public image should support alt text."
-   Prototype: slides 13, 29 and 30. Filters: All, Events, Cultural Activities, Community Service, Youth Programs, Meetings. Albums show a title overlay.
-   Dependencies: PUB-001 (events link), and Supabase Storage for real image files (not created yet).

## SCOPE

-   Tables in `app` (one migration): `media_assets` (id, storage_key, mime_type, size, alt_text, width, height), `galleries` (id, title, category, event_id nullable, status, published_at), `gallery_items` (gallery_id, media_asset_id, caption, sort_order). `storage_key` is a validated relative key, never a URL or path from a visitor.
-   API: `GET /api/v1/galleries?category=` (published albums with a cover and photo count) and `GET /api/v1/galleries/{id}` (album with its photos). Drafts return 404.
-   Pages: album grid with the category tabs, an album page with the photo grid and a keyboard-accessible viewer (lightbox) with captions.
-   Local sample albums only, with generated placeholder tiles and sample alt text. No uploads yet: that is a later admin task.

## UNCERTAINTY

-   Real photos need Supabase Storage and a public bucket. Until then the pages render placeholder tiles, and photo URLs are built from `storage_key` in one place so switching is a single change.
-   Categories: use the six in the prototype as a fixed list unless the owner wants them editable.
-   Photos of identifiable people: owner to confirm consent practice before real images are published.

## ACCEPTANCE CRITERIA

-   [ ] Draft albums and unpublished items are never returned.
-   [ ] Filters, empty, loading and error states; viewer works with keyboard and has alt text.
-   [ ] Migration reversible and covered by tests; API and contract tests; Playwright baselines.
