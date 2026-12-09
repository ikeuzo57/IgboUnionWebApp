# Igbo Union Digital Platform — Claude Code Instructions

Owner: Principal Engineer. Source of truth: approved Blueprint, proposal, ADRs, and UI prototypes.

## Mission
Build the platform as small production-quality vertical slices while minimizing rework, token usage, infrastructure cost, and architectural drift.

## Approved stack
- Next.js + React + TypeScript + Tailwind CSS
- Python 3.13 + FastAPI + Pydantic v2
- SQLAlchemy 2.x + Alembic
- Supabase Auth + PostgreSQL + Storage
- Cloudflare Workers via OpenNext/DNS/CDN/TLS
- DigitalOcean Basic Droplet + Docker
- GitHub Actions
- Modular monolith; pgvector/RAG is future scope

## Non-negotiable rules
1. Read `PROJECT_STATE.md` and the current task before implementation.
2. Read only Blueprint sections relevant to the task.
3. Blueprint and accepted ADRs override guesses.
4. Approved prototype is the UI source of truth; do not redesign it.
5. Core business flow is Next.js -> FastAPI -> Supabase PostgreSQL.
6. Next.js may use Supabase Auth but not directly manipulate sensitive business tables.
7. FastAPI enforces authorization; Next.js guards are not a security boundary.
8. Never expose privileged Supabase credentials to Next.js.
9. Never generate, log, store, or email plaintext/reusable passwords.
10. Every schema change requires Alembic.
11. Sensitive mutations require audit logging.
12. No microservices, Kubernetes, Kafka, Redis, or new paid infrastructure without an approved ADR.
13. Do not add dependencies without a clear need.
14. Keep changes limited to the current task.
15. Never run destructive production operations automatically.
16. Production deployment/destructive migrations require explicit human approval.
17. Do not report completion unless required validation passes.

## Membership invariant
`Join Us -> Application -> Admin Review -> Approval -> Supabase Invitation -> Activation -> Login -> Member Dashboard`

## Working method
Inspect task and affected code -> short plan -> smallest complete vertical slice -> tests -> validation -> risk-appropriate review -> concise completion report -> update `PROJECT_STATE.md`.

## Context discipline
- One task/ticket per session when practical.
- `/clear` before unrelated work; `/compact` only when continuing the same long task.
- Prefer targeted search/read over broad repository reads.
- Put procedures in skills and file-specific constraints in rules.
- Use isolated subagents for review/research.
- Keep explanations concise unless a design decision requires detail.

## Model routing
Run `/model` to confirm current availability.
- Haiku: mechanical edits, search, summaries, simple scaffolding, repetitive low-risk work.
- Sonnet: default for features, tests, refactors, CI/CD, routine debugging.
- Opus: architecture, difficult debugging, complex authorization, security-sensitive design/review, production-readiness reasoning.
Before escalating to Opus, first ask whether the task can be split into a smaller Sonnet task.

## Expected completion report
Implementation summary; files changed; database/API/UI changes; tests/validation; security considerations; assumptions; blockers/decisions.

## Next.js implementation and hosting decision (proposed hosting, pending validation)
- Next.js App Router, React, strict TypeScript, Tailwind CSS; shadcn/ui and Radix UI as needed. Use React Hook Form and Zod for complex forms, TanStack Query for client-side server state, Vitest and React Testing Library for unit tests, Playwright for E2E.
- Prefer Server Components for public content and Client Components for interaction. Use supported Supabase SSR cookie/session helpers; validate identity server-side. Never cache authenticated or member-specific responses in shared caches. Do not store tokens manually in localStorage. FastAPI remains the sole business API and authorization boundary; Next.js route handlers may proxy or handle auth callbacks, not duplicate domain logic.
- Deploy full Next.js to Cloudflare Workers using OpenNext; validate adapter compatibility, Node version, SSR, cookies, preview and production builds in Phase 1. No static export assumption. DigitalOcean remains FastAPI host. If compatibility or cost fails, request approval for a Node container on DigitalOcean after capacity review.
- Pin compatible supported versions and lockfiles during bootstrap. CI: npm ci, lint, typecheck, Vitest, next build, adapter build and preview smoke test. Keep service-role keys exclusively in FastAPI. Public configuration only in NEXT_PUBLIC_* variables.
- Existing $39–$58/month infrastructure estimate is provisional, not a verified Workers quote; validate incremental hosting charges before commitment. $3,200 development fee and 14–18 week plan remain unchanged.
