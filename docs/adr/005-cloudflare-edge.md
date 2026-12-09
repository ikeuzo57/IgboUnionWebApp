# ADR --- Cloudflare Edge and Frontend

**Status:** Accepted (amended: Pages wording superseded by ADR-011; Workers hosting pending Phase 1 validation)

## Context

The Igbo Union Digital Platform requires a low-cost, maintainable
implementation consistent with the approved Blueprint.

## Decision

Use Cloudflare for DNS/CDN/TLS and API DNS. The Next.js app is deployed to
Cloudflare Workers via OpenNext (not Cloudflare Pages static hosting), subject
to Phase 1 validation per ADR-011. Fallback: Node container on DigitalOcean,
with approval.

## Consequences

-   Agents must follow this decision unless a superseding ADR is
    explicitly approved.
-   Material deviations require Principal Engineer review.

## Next.js implementation and hosting
Authoritative decision: `docs/adr/011-nextjs-frontend.md` (read it for Next.js, hosting and CI details). Non-negotiable: FastAPI is the sole business API and authorization boundary; service-role keys only in FastAPI; no tokens in localStorage; Workers/OpenNext hosting is proposed pending Phase 1 validation.
