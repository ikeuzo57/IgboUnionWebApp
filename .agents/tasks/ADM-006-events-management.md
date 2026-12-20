# ADM-006 (events part) — Manage events in the Admin Portal

Status: built; automated checks and security review done. Unticked items wait for the owner's check and CI.

## ROLE
Full-stack implementation agent (fastapi, nextjs, testing and security-review skills).

## TASK
**User story:** As a Secretary, I can add and publish the Union's events, so that the public site is
up to date without a developer.

**Goal:** the smallest complete slice: list, add, edit, publish, cancel and remove events.

## CONTEXT
**Blueprint reference:** v3.5 events rows of the data model and API tables; Figure 4.3 (sidebar
"Events Management").
**ADR reference:** 003, 007, 010, 011, 013.
**UI reference:** the portal layout and table built in MEM-003; the prototype has no events editor.
**Dependencies:** PUB-001 (events), MEM-003 (portal). No server, email provider or new secret.

## SCOPE
1. A list of all events (drafts included), filtered by upcoming, past and status.
2. A form to add and edit: title, description, location, start, end and categories.
3. Publish a draft, cancel a published event, and delete a draft.
4. "Events Management" in the portal sidebar.
5. Portal fix needed for a second section: each page checks its own section's permission, the
   sidebar highlights the current section, and `/admin` opens the first section the person may use.

## CONSTRAINTS
- Change: `content.manage`. Read: `content.manage` or `view.all`. Second factor on every request.
- New events are drafts. Drafts and cancelled events never appear on public pages (as today).
- Times are entered and shown in St. Louis time, including across daylight saving changes.
- A save carries the version the officer opened; if someone else saved since, answer 409 and change
  nothing.
- Every create, change, publish, cancel and delete is audited.
- Text is plain text. Existing `image_path` values are left as they are.
- No new dependency. Migration only if the save check needs one.

## DECISIONS (owner agreed to all, 2026-12-19)
1. **Who manages events:** Secretary, Assistant Secretary and a Content Manager; President and Vice
   President view only.
2. **Publishing:** the person who wrote an event may publish it; no second approval.
3. **Removing:** only drafts can be deleted. A published event is cancelled, which hides it and
   keeps the record.
4. **Past events:** stay editable, to correct mistakes.
5. **Pictures:** not in this task; they arrive with image storage.

## DEFERRED
Event images, registration and RSVP, attendance, recurring events, managing categories, notifying
members, restoring a cancelled event.

## ACCEPTANCE CRITERIA
- [x] A member, a Treasurer, a Super Admin without another role and an officer without the second
      factor cannot read drafts or change anything.
- [x] A new event is invisible to the public until published, then appears; cancelling hides it.
- [x] End before start is refused; times display as entered in St. Louis time.
- [x] A second officer's out-of-date save is refused.
- [x] Every change has an audit entry.
- [x] The pages work on desktop and phone.

## VALIDATION
- [x] lint and type checks
- [x] unit and integration tests, including the permission matrix
- [x] browser tests for signed-out redirects
- [x] screenshots of the pages with sample data
- [ ] manual check locally with a Secretary role
- [x] security review
