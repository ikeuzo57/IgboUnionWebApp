# ADR-011 — Next.js frontend and container hosting

Status: Accepted. Supersedes the earlier Cloudflare Workers/OpenNext proposal. Amends ADR-004 and ADR-005.

## Frontend
- Next.js App Router, React, strict TypeScript, Tailwind CSS; shadcn/ui and Radix UI as needed. Use React Hook Form and Zod for complex forms, TanStack Query for client-side server state, Vitest and React Testing Library for unit tests, Playwright for E2E.
- Prefer Server Components for public content and Client Components for interaction. Use supported Supabase SSR cookie/session helpers; validate identity server-side. Do not store tokens manually in localStorage.
- FastAPI remains the sole business API and authorization boundary; Next.js route handlers may proxy or handle auth callbacks, not duplicate domain logic. Keep service-role keys exclusively in FastAPI. Public configuration only in NEXT_PUBLIC_* variables.
- Pin supported versions and lockfiles during bootstrap.

## Hosting and delivery
- Next.js (`output: "standalone"`, port 3000) and FastAPI (port 8000) are separate Docker containers on one DigitalOcean Basic Droplet, run by Docker Compose behind Nginx. Only Nginx is exposed.
- Same-origin routing: `/api/v1/` goes to FastAPI; everything else goes to Next.js. The Next.js auth callback path is separate from `/api/v1/`. No CORS is needed.
- Cloudflare provides DNS/CDN/TLS only (Full strict). Never shared-cache authenticated responses.
- GitHub Actions builds images and publishes them to GHCR (private). Deploy by image digest; retain previous digests for rollback. Never build on the Droplet. Production deploys require manual approval.
- CI: npm ci, lint, typecheck, Vitest, next build, Docker build, Compose smoke test.
- Cost: the Blueprint v3.5 planning estimate ($39.40–$58.40/month plus domain) covers hosting; there is no separate frontend hosting charge. $3,200 development fee and 14–18 week plan unchanged.

## Environments
- UAT is `staging.<domain>`, deployed automatically from the `uat` GitHub branch; production is `<domain>`, deployed from `main` with manual approval. Branch flow: feature -> `uat` -> `main`.
- UAT uses its own Supabase project, its own env file and `compose.uat.yml`; never share production data or keys with UAT.

## UAT placement
- Decided: UAT runs on the same Droplet as production, with its own Nginx server block, Compose project, ports and env file. Keep UAT memory limits (`mem_limit`) so it cannot starve production; add swap. If memory or isolation becomes a problem, move UAT to its own Droplet (about +$12/month, needs owner approval and a superseding note here).
