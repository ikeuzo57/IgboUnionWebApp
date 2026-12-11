# Task PUB-001 --- Public Events Proof Slice

Status: approved by the Principal Engineer; PR A merged; PR B (pages) built, awaiting owner review of screenshots.

## ROLE

Full-stack implementation agent using the nextjs, fastapi, database and testing skills.

## TASK

**User story:** As a visitor, I want to see published upcoming events and event
details so that I can participate in Union activities.

**Goal:** the first real vertical slice: browser -> Next.js -> FastAPI -> PostgreSQL,
running locally and in CI.

## CONTEXT

-   Blueprint v3.5 section 17, plus the Events rows of the data model and API tables.
-   Prototype: proposal v13 slides 12, 27 and 28 (Programs & Events).
-   ADR-006 (approved UI), ADR-010 (OpenAPI contract), ADR-011.

## SCOPE

Delivered as two pull requests into `uat`.

### PR A: data and API

-   Tables in `app`: `events`, `event_categories`, `event_category_links`, with one Alembic migration.
    -   `events`: id, title, description, location, starts_at, ends_at, image_path, status,
        created_at, updated_at. `location` and `image_path` are shown by the prototype but
        are not in the Blueprint table.
    -   `status`: draft, published, cancelled, completed.
-   `GET /api/v1/events` with `when` (upcoming or past), `period` (the date filter),
    `category`, `q`, `limit`, `offset`.
-   `GET /api/v1/events/{id}`; 404 for anything not public.
-   `GET /api/v1/event-categories` (needed by the filter and sidebar; not in the Blueprint API table).
-   Local-only sample data command, using the three prototype events with future dates.
    It refuses to run when `APP_ENV` is not `local`.

### PR B: pages

-   Shared public header and footer.
-   `/events`: hero, Upcoming / Past / Categories tabs, search, category and date filters,
    event cards, "Host an Event" card, category sidebar.
-   `/events/[id]`: event details.
-   Loading, empty and error states; layouts for phone, tablet and desktop.
-   Server-side data fetching from FastAPI over the Compose network. Pages render per
    request, so the build does not need a running API.
-   TypeScript types written by hand and checked against the exported OpenAPI document
    (openapi-typescript does not support TypeScript 6).
-   Playwright end-to-end tests and screenshot baselines, run in CI.

## NEW DEPENDENCIES

Development only: Playwright (ADR-006 evidence).

## CONSTRAINTS

-   Match the approved prototype; do not redesign it.
-   Public endpoints return only public fields of public events.
-   Next.js does not query the database.
-   No create, edit or delete endpoints: those need authentication, which does not exist yet.
-   No event registration, no sponsor placement, no newsletter subscription.
-   Header and footer entries for unbuilt features (Login, Join Us, Subscribe, search icon,
    other pages) are shown but inactive.
-   No Redis, queues, microservices or new infrastructure. Migrations never run at startup.

## DECISIONS TO CONFIRM

1.  **UAT deployment moves out of this task** into a separate infrastructure task. It needs
    a Droplet, a domain and a Supabase UAT project. The Phase 1 exit gate (working in UAT)
    still applies and is met when that task deploys this slice.
2.  **Event detail page.** The prototype has no detail screen. Propose a simple page using the
    same header, footer, type and colours, for approval from a screenshot.
3.  **Categories.** Use the seven sidebar categories (Cultural Events, Educational Programs,
    Youth & Leadership, Community Service, Business & Networking, Social & Family, Virtual
    Events). Card chips show these, not the extra labels on the mock cards (Food, Awards).
4.  **Visibility.** Published and completed events are public. Draft and cancelled events are
    hidden. Upcoming means not yet ended.
5.  **Images.** Until original artwork is supplied, use neutral placeholders for the logo,
    hero and event photos. Screenshots of the mock are not used as artwork.
6.  **Date filter options:** all dates, this month, next three months, this year.
7.  Times are shown in St. Louis time (America/Chicago).

## UNCERTAINTY

Stop and report if a business rule, a screen not covered above or a Supabase feature is needed.

## NEEDED FROM THE OWNER

Logo, hero image and event photos (original files), and the exact footer text; the mock's
small text is not legible enough to copy reliably.

## INPUT

``` yaml
affected_roles: [Visitor]
api_requirements:
  - GET /api/v1/events
  - GET /api/v1/events/{id}
  - GET /api/v1/event-categories
data_requirements:
  - events
  - event_categories
  - event_category_links
security_requirements:
  - public endpoints expose only public fields of public events
  - bounded page size and search length; search wildcards escaped
```

## ACCEPTANCE CRITERIA

-   [ ] Visitor can view published upcoming events and past events.
-   [ ] Visitor can search and filter by category and date.
-   [ ] Visitor can open event details.
-   [ ] Draft and cancelled events are not exposed by any endpoint.
-   [ ] Owner approves screenshots of both pages at 1440 px and 390 px wide.
-   [ ] API and UI error and empty states are handled.
-   [ ] Migration upgrade, check and downgrade pass on a disposable database.
-   [ ] Lint, type check, unit, integration and end-to-end tests pass; CI passes.
-   [ ] Review has no unresolved critical or high findings.
