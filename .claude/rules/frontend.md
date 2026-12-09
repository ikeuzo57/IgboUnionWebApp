---
paths:
  - "frontend/**"
---
Preserve the approved UI. Use Next.js / React, shadcn/ui + Radix UI, Tailwind CSS. Prefer reusable React components. Keep HTTP access in services. Include loading/empty/error/responsive/accessibility states. Never directly access sensitive Supabase business tables. UI-sensitive changes require Playwright visual evidence.

## Next.js implementation and hosting
Authoritative decision: `docs/adr/011-nextjs-frontend.md` (Next.js, container hosting, CI). Non-negotiable: FastAPI is the sole business API and authorization boundary; service-role keys only in FastAPI; no tokens in localStorage; Next.js and FastAPI run as separate Docker containers behind Nginx on the DigitalOcean Droplet; Cloudflare is DNS/CDN/TLS only; never shared-cache authenticated responses.
