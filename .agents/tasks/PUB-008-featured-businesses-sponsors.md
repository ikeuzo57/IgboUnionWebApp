# PUB-008 and ADM-007 (first slice) — Featured Businesses & Sponsors

Status: decisions agreed. Built after ADM-006 (events).

## ROLE
Full-stack implementation agent (database, fastapi, nextjs, testing and security-review skills).

## TASK
**User story:** As a Secretary, I can choose which businesses and sponsors the Home page features, so
that visitors see real supporters.

**Goal:** replace the sample businesses on the Home page with sponsors officers manage.

## CONTEXT
**Blueprint reference:** v3.5 sections 13 and 18, user story US-008; BR-007.
**ADR reference:** 003, 007, 010, 011, 013.
**UI reference:** the approved Home page section "Support Our Community / Featured Businesses &
Sponsors" (already built with placeholders); prototype sidebar "Advertising & Sponsors".
**Dependencies:** ADM-006 (portal with several sections).

## SCOPE
1. Migration: `app.sponsors` (name, tagline, website, status, order, optional start and end dates).
2. Public `GET` of sponsors that are published and within their dates, in order.
3. Officers list, add, edit, order, publish and hide sponsors at `/admin/sponsors`.
4. Home page shows them, keeping the approved design; each shows its initial until logos exist. The
   section is hidden when there are none.
5. The Home page sponsor count comes from this table.
6. Sample sponsors in the local sample data, so tests and screenshots have something to show.

## CONSTRAINTS
- Change: `content.manage`. Read in the portal: `content.manage` or `view.all`. Second factor.
- The public answer holds only name, tagline and website.
- Website addresses must be `https://`, so a link cannot run code. Links open with
  `rel="noopener noreferrer sponsored"`.
- A sponsor past its end date stops appearing by itself.
- Every change is audited. No new dependency or secret.

## DIFFERENCE FROM THE BLUEPRINT
Section 13 splits advertising into businesses, packages, placements and campaigns. This slice uses
one table for the one placement the site has. The others come with paid packages.

## DECISIONS (owner agreed to all, 2026-12-19)
1. **Who manages sponsors:** the same officers as events.
2. **Publishing:** one officer may add and publish; no second approval. The Blueprint asks for
   approval before an advertisement is published; the owner chose not to require it.
3. **Dates:** start and end dates are optional.
4. **Logos:** wait for image storage; initials until then.
5. **"Become a Sponsor" and "Advertise Your Business":** stay inactive.

## DEFERRED
Logos, sponsor enquiry page, packages and prices, payments, other placements (events,
newsletters), view and click counts.

## ACCEPTANCE CRITERIA
- [ ] Only published sponsors within their dates appear, in the chosen order.
- [ ] With none, the section is not shown.
- [ ] Unauthorized people and officers without the second factor cannot change anything.
- [ ] A website that is not `https://` is refused.
- [ ] Every change has an audit entry.
- [ ] The Home page matches the approved design on desktop and phone.

## VALIDATION
- [ ] lint and type checks
- [ ] unit and integration tests, including migration up and down
- [ ] browser tests and updated Home page screenshots
- [ ] manual check locally
- [ ] security review
