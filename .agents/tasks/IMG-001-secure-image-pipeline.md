# IMG-001 — Secure image processing and storage foundation
## ROLE
Senior FastAPI, database and security engineer; use image-management, fastapi, database and testing skills.
## TASK
As an authorized content editor, I can upload a quality photograph into an authorized draft resource so that validated optimized assets can later be displayed in approved pages.
## CONTEXT
Blueprint v3.6 §33; docs/architecture/image-management.md; ADR-008 and ADR-003. Depends on FND-001 and foundation/auth/storage/migration gates plus PUB-001 proof slice. Use existing models and identity conventions.
## CONSTRAINTS
Use bounded Pillow processing, no upscale/raw originals or public drafts; private masters/variants, ownership and per-operation authorization, idempotency, failure compensation, UTC audit, no external paid services. Do not expand into PDF, RAG or other modules. No production deployment.
## UNCERTAINTY
Check existing API/schema, permission matrix, app process/concurrency. Resolve blockers before implementation; use the spec's initial limits only after UAT capacity validation.
## INPUT
```yaml
affected_roles: [Admin, authorized ContentManager, authorized Member where applicable]
api: [POST /api/v1/media/images, GET /api/v1/media/images/{id}, GET /api/v1/media/images/{id}/variants/{variant_id}]
data: [media_assets, media_variants, existing owner relations, audit events]
security: [JWT, object-level authorization, bounded decoding, private storage, no-store]
```
## OUTPUT
Pillow pinned/version justified, service/adapter, Alembic migration, private Storage policies, endpoint schemas/OpenAPI, unit and integration tests, cleanup command dry-run, local and UAT benchmark instructions.
## ACCEPTANCE CRITERIA
- [ ] Valid upload is re-encoded with orientation fixed, no EXIF/GPS, no enlargement, ready variants and private master; original bytes not served.
- [ ] Corrupt/unsupported/mismatched/animated/oversized content denied; API/Nginx bounds and concurrency tested.
- [ ] Unauthorized owner/read/variant requests denied; no public draft URLs or key leaks; private stream no-store.
- [ ] Storage failure and duplicate/idempotent retry covered, no partially ready assets; cleanup dry-run.
- [ ] Migration and OpenAPI/client compatibility; CI/tests pass; capacity evidence or explicit blocker.
