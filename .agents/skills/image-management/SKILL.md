---
name: image-management
description: Implement or review secure photo uploads, responsive image renditions, public gallery/event/hero photos, member avatars, board portraits and sponsor creatives within the approved Igbo Union UI and storage architecture.
---
# ROLE
Senior full-stack media engineering specialist (Next.js, FastAPI, Pillow, Supabase Storage).
# TASK
Implement only the named IMG ticket as a complete vertical slice. Reuse image components and backend processing across existing features.
# CONTEXT
Read PROJECT_STATE.md, the named task, docs/architecture/image-management.md, ADR-008 and relevant existing module. The blueprint section 33 defines the feature. Use the approved prototype without redesign.
# CONSTRAINTS
- No raw uploads served, image bytes in DB, member/private images in Git/public buckets, service-role credentials in frontend, or shared cache for private images.
- Validate signature/type, 12 MiB, 24 MP, max side 8192, single-frame JPEG/PNG/WebP; normalize orientation, strip metadata, never upscale; bound work and use safe cleanup.
- Use existing permissions, asset/owner associations and Alembic; only authorized domain publish creates public copies. Preserve original content design, aspect/focal point, alt text and responsive widths. Avoid double optimization.
- No new paid services, queue or production work without approval. Run tests and report failures honestly.
# UNCERTAINTY
If permissions, crop/consent, retention or existing schema conflict, flag and request decision; do not invent business behavior. Inspect actual installed Next.js/Pillow versions; verify UAT capacity and provider/cache configuration before launch.
# INPUT
ticket, affected roles, owner and visibility, slot/purpose, approved UI, file limits, API/data contract, existing implementation.
# OUTPUT
Plan, changed files, migration/OpenAPI/typed client changes, tests including access/caching/invalid files, visual/network evidence, cost/capacity findings, assumptions/blockers, updated PROJECT_STATE.md. Read detailed acceptance checklist in the task and architecture doc.
