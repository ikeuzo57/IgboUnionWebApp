# Task PUB-002 --- Public Home Page

Status: approved by the Principal Engineer with the changes below; built, awaiting PR.

## ROLE

Frontend implementation agent using the nextjs and testing skills. One small backend addition: the public stats endpoint and its table (see Owner decisions).

## TASK

**User story:** As a visitor, I want a landing page that explains the Union and shows what is coming up, so that I can decide to attend an event or join.

**Goal:** replace the placeholder `/` page with the approved Home screen, reusing the events API from PUB-001.

## CONTEXT

-   Prototype: proposal v13 slides 10, 23 and 24 (Landing Page). Layout and copy follow the prototype; colours come from the logo (ADR-006 amendment).
-   ADR-006 (approved UI), ADR-010 (OpenAPI contract), ADR-011.
-   Dependencies: PUB-001 (merged). The header and footer already exist.

## CONSTRAINTS

-   Next.js talks only to FastAPI; no new endpoint is needed (`GET /api/v1/events?when=upcoming&limit=3`).
-   Do not invent data. Sections whose data does not exist yet are left out, not filled with sample content.
-   No new dependencies. Preserve the approved layout; no redesign.
-   Do not modify unrelated modules.

## SCOPE

### Built in this task

-   Hero: eyebrow, headline, subtitle, "Become a Member" and "View Upcoming Events" buttons, motto and the right-hand keyword list. The hero image is a placeholder until the owner supplies the file.
-   Stats strip and the "Join a vibrant community" card.
-   "Upcoming Events": the next three events from the API, reusing the existing event card; "View all events" links to `/events`. Empty and error states for when there are none or the API is down.
-   "Partner With Us" band with the four benefit icons. Its "Advertise Your Business" button stays inactive until the Sponsors task.
-   Existing header and footer; the active nav item is Home.
-   Phone layout (the prototype is desktop only; stacked sections, same rule as the Events pages).

### Deferred, because the data does not exist yet

-   "Latest Igbo News" panel: PUB-009 (needs the approved news-source list, an open decision).
-   "Support Our Community" sponsor carousel: PUB-008.
-   Footer newsletter sign-up: with PUB-005 (Newsletters). The form stays out until it can work.
-   The "Join Us", "Become a Member" and "Login" targets stay inactive until MEM tasks; "Become a Member" can point to the Membership information page when PUB-006 lands.

## OWNER DECISIONS (2026-12-11)

-   Stats are placeholders now but database-driven: `GET /api/v1/stats` returns events this year (calculated from `events`) plus members, newsletters, programs and sponsors from a new `app.site_stats` table (migration 0003). A count with no row is left off the page. Local sample data fills the four placeholders; production starts empty. Each count moves to a live calculation when its module is built. Counts are shown exactly, without the prototype's "+".
-   Hero image supplied (`docs/ui-reference/hero/`, web copy `frontend/public/images/hero/hero.webp`).
-   Motto is "Onye aghala nwanne ya".
-   The sponsor carousel is built with clearly generic placeholder entries ("Sample Business 1"...) until PUB-008. The news panel and footer newsletter form stay out.

## UNCERTAINTY

-   Known decisions: layout from the prototype; real events only; deferred sections are omitted rather than faked.
-   Open decisions (need the owner):
    1.  **Stats strip.** The prototype shows 300+ members, 12+ events this year, 40+ newsletters, 15+ programs and 25+ sponsors. Are these real figures? Proposed: show them as fixed text you confirm, kept in one file so they are easy to change, and move to live counts when the data exists. Events this year could be real now.
    2.  **Hero image.** Needs the original file (St. Louis skyline and arch with the figure in the red cap) in a usable size. A placeholder is used until then.
    3.  **Motto and keyword list.** Taken as written in the prototype; confirm the wording.

## INPUT

``` yaml
affected_roles: [visitor]
api_requirements: [GET /api/v1/events?when=upcoming&limit=3 (existing)]
data_requirements: []
security_requirements: [no new endpoints, server-side fetch only, no user input rendered as markup]
```

## OUTPUT

Expected implementation:

-   database: none
-   API: none
-   UI: Home page and its sections as components, loading/empty/error states, responsive layout
-   audit: none
-   tests: component tests, Playwright desktop and mobile with screenshot baselines (same pinned image as the Events pages)

## ACCEPTANCE CRITERIA

-   [ ] `/` shows the sections listed under "Built in this task" in the prototype's order and layout.
-   [ ] Upcoming events come from the API; the page shows a proper empty state with no events and an error state when the API is down.
-   [ ] No sample news, sponsors or invented statistics appear.
-   [ ] Works at 1440 px and 390 px; keyboard accessible; one `h1`.
-   [ ] Colours use the logo tokens already in `globals.css`.

## VALIDATION

-   [ ] lint and type check
-   [ ] unit/component tests
-   [ ] E2E (Playwright, desktop and mobile)
-   [ ] visual regression baselines, reviewed by the owner
-   [ ] build and Docker image
