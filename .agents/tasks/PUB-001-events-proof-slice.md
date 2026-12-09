# Task PUB-001 --- Public Events Proof Slice

## ROLE

Full-stack implementation agent using the Next.js, FastAPI, database,
testing, and deployment skills.

## TASK

**User story:** As a visitor, I want to see published upcoming events
and event details so that I can participate in Union activities.

**Goal:** Prove the complete production architecture from Next.js
through FastAPI to Supabase and UAT deployment.

## CONTEXT

Blueprint scope includes Programs & Events on the public website. This
is the Phase 1 proof slice before broad feature development.

## CONSTRAINTS

-   Match the approved Programs & Events prototype.
-   Public API returns only published/visible events.
-   Next.js does not query the events table directly.
-   Database changes use Alembic.
-   Keep implementation inside the modular monolith.
-   Do not add Redis, queues, microservices, or new infrastructure.

## UNCERTAINTY

If event publication/status rules are not fully defined, implement only
the minimum clearly supported published/draft distinction and flag any
richer workflow as an open decision.

## INPUT

``` yaml
affected_roles: [Visitor, ContentManager, Admin]
api_requirements:
  - GET /api/v1/events
  - GET /api/v1/events/{id}
data_requirements:
  - event
  - event_category
security_requirements:
  - public endpoints expose only published public fields
```

## OUTPUT

-   SQLAlchemy models + Alembic migration
-   FastAPI list/detail endpoints
-   OpenAPI update
-   Next.js events list/detail pages
-   Loading/empty/error states
-   Unit/integration tests
-   Playwright E2E and visual baseline
-   UAT deployment evidence

## ACCEPTANCE CRITERIA

-   [ ] Visitor can view published upcoming events.
-   [ ] Visitor can open event details.
-   [ ] Draft/unpublished events are not exposed publicly.
-   [ ] Page matches approved prototype at agreed viewport.
-   [ ] API and UI error states are handled.
-   [ ] CI passes.
-   [ ] UAT deployment passes health/smoke tests.
