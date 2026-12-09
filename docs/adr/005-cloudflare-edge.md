# ADR --- Cloudflare Edge

**Status:** Accepted (amended: Cloudflare is DNS/CDN/TLS only; Pages and Workers/OpenNext are not used; see ADR-011)

## Context

The Igbo Union Digital Platform requires a low-cost, maintainable
implementation consistent with the approved Blueprint.

## Decision

Use Cloudflare for DNS, CDN and TLS in front of the DigitalOcean Nginx origin.
Do not host application code on Cloudflare (no Pages, Workers, OpenNext or
Wrangler). Use Full (strict) TLS with a valid origin certificate.

## Consequences

-   Agents must follow this decision unless a superseding ADR is
    explicitly approved.
-   Material deviations require Principal Engineer review.
-   Restrict origin ports to Cloudflare IP ranges; read the real client IP
    from `CF-Connecting-IP`.
-   Never shared-cache authenticated or member-specific responses; bypass
    cache for `/api/*`.
