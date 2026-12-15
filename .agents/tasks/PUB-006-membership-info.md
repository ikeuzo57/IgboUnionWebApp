# Task PUB-006 --- Membership information page

Status: approved and built. Owner decisions: no prices for now; the Union has a single membership (every member is a regular member, no age brackets), so the prototype's Family, Student and Associate types are not used.

## ROLE

Frontend implementation agent (nextjs and testing skills). No backend change.

## TASK

**User story:** As a visitor, I want to see the benefits and categories of membership, so that I can decide to join.

**Goal:** the public Membership page at `/membership`.

## CONTEXT

-   Blueprint v3.5: "Benefits, membership categories, CTA and eligibility information."
-   Prototype: slides 15, 33 and 34. Benefits list, "Choose Your Membership Type" (Regular $50, Family $100, Student $25 per year), eligibility and a Join call to action.
-   Dependencies: none. The application form belongs to the MEM tasks; the Join button stays inactive until MEM-002.

## SCOPE

-   Page with banner, benefits list, membership categories with prices, eligibility notes and the Join call to action. Content in one file (`frontend/src/content/membership.ts`).
-   **This page does not collect money or applications.** Selecting a type only highlights it.

## UNCERTAINTY

-   "Final dues categories and rules" is an open decision (PROJECT_STATE). The prototype prices are shown only after the owner confirms them; otherwise the category cards omit prices.
-   Banner photo (smiling family) is not in the repository; owner supplies it, or a plain banner is used.

## ACCEPTANCE CRITERIA

-   [ ] Matches the prototype at 1440 px and 390 px; radio choice is keyboard accessible.
-   [ ] Only owner-confirmed categories and prices appear.
-   [ ] Lint, type check, unit tests, Playwright baselines.
