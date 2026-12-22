# ADM-008 — Audit Logs viewer

Status: decisions agreed 2026-12-21; built. Security review, browser suite and the owner's check pending.

## ROLE
Full-stack implementation agent (fastapi, nextjs, testing and security-review skills). Security
review is mandatory: the log shows who did what across the whole platform.

## TASK
**User story:** As Tech or the President (second Super Admin), I can read the audit log, so that I
can see who changed what and when, and notice anything unexpected.

**Goal:** a read-only, filterable viewer over the existing append-only `app.audit_logs` table.

## CONTEXT
**Blueprint reference:** v3.5 audit logging; ADR-013 (`audit.read`).
**ADR reference:** 003, 007, 008, 010, 013.
**UI reference:** the Admin Portal list pages built so far (filters, table, paging).
**Dependencies:** the audit table and entries written by the earlier tasks. No schema change.
Held today by `SUPER_ADMIN` (Tech) and `ROLE_CONFIRMER` (the President's second role).

## SCOPE
1. `GET /api/v1/admin/audit` behind `audit.read` and the second factor: newest first, 50 a page,
   with filters for action, who did it, the record it was about, and a date range.
2. `GET /api/v1/admin/audit/actions`: the list of action names that exist, for the filter.
3. Admin Portal "Audit Log" section: a table (when, who, what happened in plain words, the
   record it was about, details), the filters above, and previous/next paging.
4. Entries are shown as plain text only, details as readable "name: value" pairs, never raw JSON
   run through HTML.
5. No editing, no deleting, no export. (The database already refuses changes to the log.)

## CONSTRAINTS
- Read-only; `audit.read` only. The executive's `view.all` does not include it; Secretary,
  Treasurer and Content Manager are refused.
- Time is shown in St. Louis time; the API sends UTC.
- Answers are never cached (`private, no-store` already applies to `/admin`).
- Page size and offset are bounded; filters are exact matches or prefixes on indexed columns
  (no free-text search over details).
- Entries hold ids and fixed words, not personal data; the page still shows nothing but what
  is stored, and never looks anyone up (no name or email lookups: that needs the Supabase secret
  key and belongs to the User Roles page).

## DECISIONS (for the owner)
1. **Who can read:** Tech (`SUPER_ADMIN`) and the President when they hold `ROLE_CONFIRMER`: the
   people who already hold `audit.read`. The Vice President and all other officers cannot.
2. **Who is shown:** the person's account id (first 8 characters, full id on hover) and whether it
   was a person, the command line or the system. Names and emails arrive with the User Roles page.
3. **What the details look like:** for example "from: new, to: read". Long lists of ids (such as
   those on list-read entries) are shown as a count with the first few ids.
4. **Filters:** action (a list), actor (an account id), record (an id) and from/to dates. Newest
   first, 50 per page.
5. **Reading the log is not itself logged.** The log holds no personal data, and logging every
   page view would flood it. Server logs still record the request. Say if you want each view
   recorded, and I will add one "log viewed" entry per page opened.
6. **No export** for now (a CSV could hold ids that someone might misuse; add later if the
   committee asks).
7. **Retention** stays undecided; nothing is deleted.

## DEFERRED
Names and emails for actors (User Roles page), export, alerts on unusual activity, a retention
job, searching inside details.

## ACCEPTANCE CRITERIA
- [ ] Tech and a President holding `ROLE_CONFIRMER` can list and filter the log.
- [ ] Everyone else (Secretary, Treasurer, Vice President, Content Manager, members, signed out,
      and officers without the second factor) is refused.
- [ ] Filters and paging return exactly the matching entries; bad filter values are refused.
- [ ] Nothing in an entry can run as HTML; times show in St. Louis time.
- [ ] The page offers no way to change an entry.

## VALIDATION
- [ ] lint and type checks
- [ ] unit and integration tests
- [ ] full browser suite and smoke test in the isolated Docker stack
- [ ] screenshots on desktop and phone
- [ ] manual check by the owner
- [ ] security review
