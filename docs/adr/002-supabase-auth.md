# ADR --- Supabase Authentication

**Status:** Accepted

## Context

The Igbo Union Digital Platform requires a low-cost, maintainable
implementation consistent with the approved Blueprint.

## Decision

Use Supabase Auth for identity, invitation, password reset,
sessions/JWT, and privileged-role MFA expectations.

Password hashing is done by Supabase Auth, which uses bcrypt. This replaces the
Blueprint section 14 line requiring Argon2id: the application never receives,
hashes or stores passwords.

## Consequences

-   Agents must follow this decision unless a superseding ADR is
    explicitly approved.
-   Material deviations require Principal Engineer review.
