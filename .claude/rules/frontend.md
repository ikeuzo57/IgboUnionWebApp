---
paths:
  - "frontend/**"
---
Preserve the approved UI. Use Next.js / React, shadcn/ui + Radix UI, Tailwind CSS. Prefer reusable React components. Keep HTTP access in services. Include loading/empty/error/responsive/accessibility states. Never directly access sensitive Supabase business tables. UI-sensitive changes require Playwright visual evidence.

## Next.js implementation and hosting
Authoritative decision: `docs/adr/011-nextjs-frontend.md` (read it for Next.js, hosting and CI details). Non-negotiable: FastAPI is the sole business API and authorization boundary; service-role keys only in FastAPI; no tokens in localStorage; Workers/OpenNext hosting is proposed pending Phase 1 validation.
