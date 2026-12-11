# Igbo Union Digital Platform — Claude Code Instructions

Owner: Principal Engineer. Source of truth: approved Blueprint, proposal, ADRs, and UI prototypes.

## Mission
Build the platform as small production-quality vertical slices while minimizing rework, token usage, infrastructure cost, and architectural drift.

## Approved stack
- Next.js + React + TypeScript + Tailwind CSS
- Python 3.14 + FastAPI + Pydantic v2 (ADR-012)
- SQLAlchemy 2.x + Alembic
- Supabase Auth + PostgreSQL + Storage
- Cloudflare DNS/CDN/TLS only (no Pages/Workers/OpenNext)
- DigitalOcean Basic Droplet: Next.js and FastAPI as separate Docker containers behind Nginx, Docker Compose
- GitHub Actions + GitHub Container Registry (GHCR) images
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

## Next.js implementation and hosting
Authoritative decision: `docs/adr/011-nextjs-frontend.md` (Next.js, container hosting, CI). Non-negotiable: FastAPI is the sole business API and authorization boundary; service-role keys only in FastAPI; no tokens in localStorage; Next.js and FastAPI run as separate Docker containers behind Nginx on the DigitalOcean Droplet; Cloudflare is DNS/CDN/TLS only; never shared-cache authenticated responses.
