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

## Next.js implementation and hosting decision (proposed hosting, pending validation)
- Next.js App Router, React, strict TypeScript, Tailwind CSS; shadcn/ui and Radix UI as needed. Use React Hook Form and Zod for complex forms, TanStack Query for client-side server state, Vitest and React Testing Library for unit tests, Playwright for E2E.
- Prefer Server Components for public content and Client Components for interaction. Use supported Supabase SSR cookie/session helpers; validate identity server-side. Never cache authenticated or member-specific responses in shared caches. Do not store tokens manually in localStorage. FastAPI remains the sole business API and authorization boundary; Next.js route handlers may proxy or handle auth callbacks, not duplicate domain logic.
- Deploy full Next.js to Cloudflare Workers using OpenNext; validate adapter compatibility, Node version, SSR, cookies, preview and production builds in Phase 1. No static export assumption. DigitalOcean remains FastAPI host. If compatibility or cost fails, request approval for a Node container on DigitalOcean after capacity review.
- Pin compatible supported versions and lockfiles during bootstrap. CI: npm ci, lint, typecheck, Vitest, next build, adapter build and preview smoke test. Keep service-role keys exclusively in FastAPI. Public configuration only in NEXT_PUBLIC_* variables.
- Existing $39–$58/month infrastructure estimate is provisional, not a verified Workers quote; validate incremental hosting charges before commitment. $3,200 development fee and 14–18 week plan remain unchanged.
