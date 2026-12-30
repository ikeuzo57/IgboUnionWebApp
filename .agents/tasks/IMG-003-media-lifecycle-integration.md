# IMG-003 — Controlled publication, replacement and reuse
## ROLE
Full-stack media/content engineer with security review.
## TASK
As an authorized content administrator, I can attach, preview, publish, replace, unpublish and archive images in existing owning modules; authorized members can see only eligible private photos.
## CONTEXT
Blueprint v3.6 §33; ADR-008; docs/architecture/image-management.md; IMG-001/002 plus content-owner publishing and applicable member/sponsor modules. Integrate as each feature arrives rather than implementing future scope early.
## CONSTRAINTS
Only domain publish/unpublish workflow copies ready sanitized variants to/removes them from public-media. Make association changes atomic/recoverable, version keys, prevent deletion while referenced, validate owner plus audience, audit sensitive changes. Do not publish member profile data without permission/consent. Use no-store for private. Previously downloaded public media cannot be recalled.
## UNCERTAINTY
Confirm final member-editable fields, sponsor/board photo consent, retention policy, module roles and actual cache invalidation before production.
## INPUT
Current permission matrix, draft/published event/gallery/sponsor/board states, member profile access, asset/variant metadata, API contract and prototype.
## OUTPUT
Owner-specific integrations, PATCH metadata and DELETE unused asset API, publish/unpublish cleanup, audit, tests, UAT visual and capacity/backup/restore evidence and runbook.
## ACCEPTANCE CRITERIA
- [ ] Drafts private; authorized publish exposes only eligible ready variants; unpublish removes public copies/invalidate caches and records result.
- [ ] Replacement creates new key/version and updates associations; referenced delete denied; failure/retry and orphan cleanup verified.
- [ ] Member/exec/admin/content-role tests cover allowed and denied access, private proxy and audit; no role escalation.
- [ ] Admin publishing and member/profile/gallery/sponsor display follow existing prototype and release scope.
- [ ] UAT load, storage/egress, backups and restore validation documented; no production until human approval.
