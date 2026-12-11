# ADR-012 — Python 3.14 runtime

**Status:** Accepted

## Context

Blueprint v3.5 and the earlier instructions name Python 3.13. No backend code
exists yet, and Python 3.14 is already installed on the development machine.

## Decision

Use Python 3.14 for local development, CI and the backend container
(`python:3.14-slim`). Keep the same minor version in all three.

## Consequences

-   Overrides the Python version in Blueprint v3.5 until the Blueprint is revised.
-   Each project uses its own virtual environment.
-   Confirm dependency support during bootstrap; falling back to 3.13 requires
    updating this ADR.
