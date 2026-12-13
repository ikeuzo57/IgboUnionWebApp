# Task PUB-003 --- About Us page

Status: draft, awaiting owner approval.

## ROLE

Frontend implementation agent (nextjs and testing skills). No backend or database change.

## TASK

**User story:** As a visitor, I want to learn who the Union is and what it stands for, so that I can decide to take part.

**Goal:** the approved About Us page at `/about`.

## CONTEXT

-   Blueprint v3.5 public pages: "Story, mission/vision, values, history/heritage, leadership and impact".
-   Prototype: proposal v13 slides 11, 25 and 26. ADR-006 (layout from prototype, colours from the logo).
-   Dependencies: PUB-002 (header, footer, hero tokens).

## SCOPE

-   Page banner ("About Us" and strapline), a left section menu (Our Story, Our Mission & Vision, Our Values, History & Heritage, Leadership, Community Impact), the content column, the quote, the four pillars (Cultural Preservation, Community Service, Education & Youth, Global Connection) and "Our Vision".
-   Content lives in one file (`frontend/src/content/about.ts`) so wording changes are a one-file edit. Static text, no database.
-   Header: "About Us" links here; add the missing "Contact" item to the header.
-   Phone layout: the section menu becomes a row of anchor links above the content.

## UNCERTAINTY

-   The prototype only has readable text for Our Story, the quote, the four pillar titles and Our Vision. **Mission, Values, History & Heritage, Leadership and Community Impact have no text in the prototype, and I will not invent it.** Owner supplies the wording (leadership names are personal data: confirm each person agrees to be listed). Until supplied, those sections are left out of the page and the menu.
-   The banner photo (statue of an Igbo figure, hills and the Arch) is not in the repository. Owner supplies it; a plain green banner is used until then.

## ACCEPTANCE CRITERIA

-   [ ] `/about` matches the prototype's layout at 1440 px and works at 390 px.
-   [ ] Only sections that have owner-approved text appear.
-   [ ] Keyboard accessible; one `h1`; menu links jump to their section.
-   [ ] Lint, type check, unit tests, Playwright desktop and mobile with baselines.
