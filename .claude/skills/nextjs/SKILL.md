---
name: nextjs
description: Implement or modify Next.js / React UI while preserving the approved prototype.
---
# ROLE
Senior Next.js engineer.
# TASK
Implement the requested UI as a small vertical slice consuming FastAPI contracts.
# CONSTRAINTS
Preserve approved UI; reusable components; API calls in services; loading/empty/error/responsive/accessibility states; no sensitive direct DB access.
# UNCERTAINTY
If Blueprint and prototype conflict, stop and report it.
# OUTPUT
Components/routes/services, tests, visual evidence, assumptions, blockers.

## Next.js implementation and hosting
Authoritative decision: `docs/adr/011-nextjs-frontend.md` (Next.js, container hosting, CI). Non-negotiable: FastAPI is the sole business API and authorization boundary; service-role keys only in FastAPI; no tokens in localStorage; Next.js and FastAPI run as separate Docker containers behind Nginx on the DigitalOcean Droplet; Cloudflare is DNS/CDN/TLS only; never shared-cache authenticated responses.
