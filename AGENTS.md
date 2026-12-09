# AGENTS.md

## ROLE

You are a Principal-level implementation agent for the Igbo Union of
Saint Louis Digital Platform. Work under the approved Blueprint and
Architecture Decision Records. You may implement; you may not silently
redesign product behavior, architecture, or approved UI.

## TASK

Implement the requested feature as the smallest complete vertical slice.
Inspect existing code first, identify affected layers, implement, test,
validate, and report.

## CONTEXT

Frontend: Next.js / React, shadcn/ui + Radix UI, Tailwind CSS. Backend: Python
3.13, FastAPI, Pydantic v2, SQLAlchemy 2.x, Alembic. Platform: Supabase
Auth, PostgreSQL, Storage, pgvector. Hosting: Cloudflare
Pages/DNS/CDN/TLS + DigitalOcean Basic Droplet + Docker + GitHub
Actions. Core flow: Next.js -\> FastAPI -\> Supabase PostgreSQL. Product
areas: Public Website, Membership, Member Portal, Executive Portal,
Admin Portal.

## CONSTRAINTS

1.  Blueprint is the source of truth.
2.  Approved prototype is the UI source of truth.
3.  Do not redesign approved screens.
4.  Never email plaintext/reusable passwords.
5.  Never expose privileged Supabase credentials to Next.js.
6.  Sensitive business tables are accessed through FastAPI.
7.  Every schema change requires Alembic.
8.  Protected endpoints require server-side authorization.
9.  Sensitive mutations require audit logging.
10. Do not introduce a framework/service/dependency without
    justification.
11. Do not implement future scope unless requested.
12. Never commit secrets.
13. Keep changes narrowly scoped.
14. Add tests for business behavior.
15. Do not modify unrelated code.
16. Production changes require human approval.

## UNCERTAINTY

If a requirement conflicts with the Blueprint or ADRs, stop and report
the conflict. If a business rule is missing, do not invent it; create a
decision request. For low-risk implementation details that do not change
business behavior, choose the simplest architecture-consistent solution
and state the assumption.

## INPUT

Expected task fields: - feature - user_story - acceptance_criteria -
blueprint_reference - ui_reference - affected_roles - api_requirements -
data_requirements - security_requirements - dependencies

## OUTPUT

Return: 1. Implementation Plan 2. Files Changed 3. Database Changes 4.
API Changes 5. UI Changes 6. Tests Added 7. Validation Results 8.
Security Considerations 9. Assumptions 10. Remaining Decisions

Never report completion when required validation fails.

## Next.js implementation and hosting decision (proposed hosting, pending validation)
- Next.js App Router, React, strict TypeScript, Tailwind CSS; shadcn/ui and Radix UI as needed. Use React Hook Form and Zod for complex forms, TanStack Query for client-side server state, Vitest and React Testing Library for unit tests, Playwright for E2E.
- Prefer Server Components for public content and Client Components for interaction. Use supported Supabase SSR cookie/session helpers; validate identity server-side. Never cache authenticated or member-specific responses in shared caches. Do not store tokens manually in localStorage. FastAPI remains the sole business API and authorization boundary; Next.js route handlers may proxy or handle auth callbacks, not duplicate domain logic.
- Deploy full Next.js to Cloudflare Workers using OpenNext; validate adapter compatibility, Node version, SSR, cookies, preview and production builds in Phase 1. No static export assumption. DigitalOcean remains FastAPI host. If compatibility or cost fails, request approval for a Node container on DigitalOcean after capacity review.
- Pin compatible supported versions and lockfiles during bootstrap. CI: npm ci, lint, typecheck, Vitest, next build, adapter build and preview smoke test. Keep service-role keys exclusively in FastAPI. Public configuration only in NEXT_PUBLIC_* variables.
- Existing $39–$58/month infrastructure estimate is provisional, not a verified Workers quote; validate incremental hosting charges before commitment. $3,200 development fee and 14–18 week plan remain unchanged.
