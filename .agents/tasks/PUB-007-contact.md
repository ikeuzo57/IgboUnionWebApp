# Task PUB-007 --- Contact page and message form

Status: built; waiting on the security review and CI. The page shows no contact details and no map until the owner supplies the real values (set them in `frontend/src/content/contact.ts`).

## ROLE

Full-stack implementation agent (database, fastapi, nextjs, testing and security-review skills). This is the first public write endpoint, so it gets a security review.

## TASK

**User story:** As a visitor, I want to send the Union a message and find its contact details.

**Goal:** the public Contact page at `/contact`, storing messages safely.

## CONTEXT

-   Blueprint v3.5: `contact_messages` (id, name, email, subject, message, status); "Rate-limit authentication, contact, application and AI endpoints"; email through Brevo/SMTP.
-   Prototype: slides 16 and 7 (contact channels, form, map, office hours).
-   Dependencies: none for storing messages. Email notification needs a provider decision.

## SCOPE

-   Table `contact_messages` in `app` (id, name, email, subject, message, status new/read/archived, created_at). No IP addresses stored.
-   `POST /api/v1/contact` with strict length limits, email validation, a hidden honeypot field, a maximum body size and a database-backed throttle (a limit per email address per hour and an overall hourly cap), returning a generic success so the form cannot be used to probe. Nginx rate limiting is added in the infrastructure task as a second layer.
-   Page: contact details block, the form with validation, success and error states, and the location panel. The map is a static image with a link out; no third-party map script is loaded (privacy and CSP).
-   Messages are readable only in the database for now; an admin inbox and notification email are later tasks.

## UNCERTAINTY

-   Address, email, phone and office hours in the prototype are blurry; owner supplies the real values.
-   Email notification provider (Brevo) is not set up; the Union would otherwise not learn a message arrived. Proposed: store now, notify when the email task lands.
-   Retention for stored messages is a leadership decision (Blueprint open item); proposed default 12 months, not yet enforced.

## ACCEPTANCE CRITERIA

-   [ ] Oversized, malformed and bot (honeypot) submissions are rejected or silently dropped with no stored row for bots.
-   [ ] Throttle test proves the limits; message text is never rendered as markup.
-   [ ] No personal data in logs; security review with no critical or high findings.
-   [ ] Migration reversible; tests; Playwright baselines for the page and the success state.
