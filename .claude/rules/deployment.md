---
paths:
  - ".github/workflows/**"
  - "infrastructure/**"
  - "**/Dockerfile"
  - "**/docker-compose*.yml"
---
Use LOCAL, UAT, PRODUCTION. Cloudflare + DigitalOcean + Supabase only unless an ADR says otherwise. Secrets stay out of Git. UAT health/smoke checks precede production. Production requires human approval. Never automate destructive production reset/downgrade operations. Include rollback notes.

## Next.js implementation and hosting
Authoritative decision: `docs/adr/011-nextjs-frontend.md` (read it for Next.js, hosting and CI details). Non-negotiable: FastAPI is the sole business API and authorization boundary; service-role keys only in FastAPI; no tokens in localStorage; Workers/OpenNext hosting is proposed pending Phase 1 validation.
