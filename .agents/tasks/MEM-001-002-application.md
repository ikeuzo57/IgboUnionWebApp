# Task MEM-001 and MEM-002 --- Membership application (API and form)

Status: built and validated; awaiting PR review. The open items below were built with the proposed defaults (full date of birth kept; fixed list plus note; no constitution statement; 12-month retention not enforced; privacy questions point to the Contact page). They are tracked in docs/BACKLOG.md for the owner to confirm. MEM-003 onwards are separate tasks.

## ROLE

Full-stack implementation agent (database, fastapi, nextjs, testing and security-review skills).

## TASK

**User story:** As a prospective member, I want to submit a membership application online, so that the Union can review it and invite me.

**Goal:** a public application form behind the Join Now and Join Us buttons, saving applications for admin review (MEM-003 onwards).

## CONTEXT

**Blueprint reference:** membership flow `Join Us -> Application -> Admin Review -> Approval -> Supabase Invitation -> Activation -> Login -> Member Dashboard`.
**UI reference:** prototype Membership page (Join Now) and the header Join Us button; the form screen itself is not in the prototype and needs approval.
**Dependencies:** none for storing applications. Review, approval, invitation and login are MEM-003 to MEM-008 and need the Supabase UAT project.

## OWNER DECISIONS (recorded)

-   Fields collected: first name, last name, email, phone, date of birth, how they heard of the Union. The address is not collected (owner decision).
-   The Union has a single kind of membership (every member is a regular member, no age brackets), so the form has no type or age field.
-   Age requirement follows the prototype: applicants must be 18 years or older. The form rejects a date of birth under 18, so no parental consent flow is needed. This is an eligibility rule, not a membership type.
-   A privacy notice suited to a non-profit cultural organization is shown on the form (draft below, for approval).
-   The approval step mentions the dues amount to the applicant.

## CONSTRAINTS

-   Personal data: stored only in the `app` schema; reachable only through FastAPI. Never logged in full; never placed in URLs.
-   Public write endpoint, so: input length limits, a hidden spam field, a limit on submissions per email address and overall per hour, no IP address stored, and a security review before merge.
-   One open application per email address; a repeat submission does not reveal whether the email is already known.
-   The form collects no payment, no passwords, no address and no government identifiers. The date of birth is validated (a real past date, at least 18 years ago), stored as a date, never logged and never shown on public pages or in lists beyond what admin review needs.
-   No emails are sent in this task (no provider yet). The applicant sees an on-screen confirmation only.
-   Schema change by Alembic; applications are never deleted automatically.

## UNCERTAINTY

-   Open decisions (need the owner):
    1.  Date of birth: it is used to confirm the 18-and-over requirement. Confirm that wording for the privacy notice, and whether to keep the full date or only record that the applicant is 18 or older. Proposed: keep the full date, since an admin may need to re-check it.
    2.  "How they heard of the Union": a fixed list (friend or member, event, social media, church or community group, other) or free text? Proposed: fixed list plus an optional "other" note.
    3.  Is a participation statement required, for example agreeing to the Union's constitution? (Not collected unless the owner wants it.)
    4.  How long are rejected or withdrawn applications kept? Proposed: 12 months, not enforced until an admin task exists.
    5.  Who is the contact for privacy questions (an official email address)?
    6.  The dues amount the approval mentions, and who sets it. MEM-004 and MEM-006 need it; this task does not.
-   Without the Supabase UAT project, applications can be saved and read in the database but cannot be approved or invited.

## DRAFT PRIVACY NOTICE (for owner approval; have the executive committee or counsel confirm before launch)

> **How we use your information**
>
> The Igbo Union of Saint Louis is a non-profit cultural organization. When you apply for membership we ask for your name, email address, phone number, date of birth (to confirm you are 18 or older) and how you heard about us.
>
> We use this information only to review your application, to contact you about it, and to manage your membership if you are accepted. A small number of authorized Union officers can see applications. We do not sell your information or share it with advertisers.
>
> We do not ask for payment details, passwords, your home address or government identification on this form. If your application is not accepted or you withdraw it, we keep your details only as long as needed for our records, and then delete them.
>
> To ask about your information, or to ask us to correct or delete it, contact [privacy contact to be confirmed by the Union].

Checkbox on the form: "I have read the privacy notice." (required).

## INPUT

``` yaml
affected_roles: [visitor]
api_requirements:
  - POST /api/v1/new_membership   # public, rate limited, honeypot field
data_requirements:
  - table app.new_membership (id, first_name, last_name, email, phone, date_of_birth, heard_about, heard_about_note, status, privacy_notice_accepted_at, created_at)
security_requirements:
  - security-review before merge; PII; no IP stored; per-email and overall limits
```

## OUTPUT

Expected implementation: database (migration, reversible); API with validation and the limits above; the application page with loading, error, success and validation states, phone and desktop; tests and Playwright baselines.

## ACCEPTANCE CRITERIA

-   [x] Applicants under 18 are refused with a clear message; the check uses the server's date.
-   [x] Valid applications are stored; invalid ones return field-level errors; unknown fields are rejected.
-   [x] Repeat, honeypot-filled and over-limit submissions are refused without leaking whether an email is known.
-   [x] No personal data in logs, URLs or error messages.
-   [x] Privacy notice shown and its acceptance recorded; the form works by keyboard and screen reader.
-   [x] Join Now and Join Us open the form; migration reversible; tests and baselines pass; security review has no critical or high findings.
