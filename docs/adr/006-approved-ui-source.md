# ADR --- Approved UI Prototype Is Source of Truth

**Status:** Accepted

## Context

The Igbo Union Digital Platform requires a low-cost, maintainable
implementation consistent with the approved Blueprint.

## Decision

The Blueprint/proposal prototype is the authoritative visual reference.
Agents may implement responsive behavior but may not redesign approved
screens without explicit Principal Engineer approval.

## Amendment, 2026-12-11

The Principal Engineer supplied the official logo and directed that the UI colours follow it.
Layout, content and structure still follow the prototype. The colours do not: they come from
the logo (lime green, gold, fez red), with darker shades of the same hues where text needs
contrast. The values and their contrast ratios are in `frontend/src/app/globals.css`.

## Consequences

-   Agents must follow this decision unless a superseding ADR is
    explicitly approved.
-   Material deviations require Principal Engineer review.
