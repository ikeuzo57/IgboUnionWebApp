---
paths:
  - ".github/workflows/**"
  - "infrastructure/**"
  - "**/Dockerfile"
  - "**/docker-compose*.yml"
  - "**/compose*.yml"
---
Use LOCAL, UAT, PRODUCTION. Cloudflare (DNS/CDN/TLS only) + DigitalOcean + Supabase + GHCR only unless an ADR says otherwise. Build images in CI, never on the Droplet; deploy by image digest and keep the previous digest for rollback. Expose only Nginx. Secrets stay out of Git. UAT health/smoke checks precede production. Production requires human approval. Never automate destructive production reset/downgrade operations. Include rollback notes.

## Next.js implementation and hosting
Authoritative decision: `docs/adr/011-nextjs-frontend.md` (Next.js, container hosting, CI). Non-negotiable: FastAPI is the sole business API and authorization boundary; service-role keys only in FastAPI; no tokens in localStorage; Next.js and FastAPI run as separate Docker containers behind Nginx on the DigitalOcean Droplet; Cloudflare is DNS/CDN/TLS only; never shared-cache authenticated responses.
