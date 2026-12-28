# ADR --- Supabase Storage

**Status:** Accepted (updated for Blueprint v3.6, pending owner review)

## Context

The Igbo Union Digital Platform requires a low-cost, maintainable
implementation consistent with the approved Blueprint.

## Decision

Use Supabase Storage for managed files/media with authorization
appropriate to public, member-only, and administrative content.

Images (update): all pictures go through one central media module
(`docs/architecture/image-management.md`). Masters and variants are stored
in private buckets; only a publish step copies approved variants to a
public bucket. Only FastAPI writes to Storage, using the secret key, which
never reaches Next.js. Processing happens in FastAPI with Pillow, one job at
a time, with no paid image service. Members may upload their own avatar
only. Orphaned images are removed by a cleanup command after a retention
period the owner sets.

## Consequences

-   Agents must follow this decision unless a superseding ADR is
    explicitly approved.
-   Material deviations require Principal Engineer review.
-   Existing event, sponsor and gallery pictures move to the module
    feature by feature (IMG-003).
