# MEM-003 to MEM-005 — Review and decide membership applications

Status: built on `feature/mem-003-application-review`; automated checks and security review done; unticked items wait for the owner's check and CI.

## ROLE
Full-stack implementation agent (database, fastapi, nextjs, testing and security-review skills).
Security review is mandatory: this task shows personal data to officers.

## TASK
**User story:** As a Treasurer or Financial Secretary, I can see who has applied to join and approve
or reject each application, so that only reviewed people become members.

**Goal:** the smallest complete slice: a list of applications, one application's details, approve,
reject, and an audit entry for every read and decision.

## CONTEXT
**Blueprint reference:** v3.5 sections 30.3 and 32.5; Figure 4.3 (Admin Dashboard prototype).
**ADR reference:** 003, 007, 009, 010, 011, 013.
**UI reference:** Figure 4.3: portal sidebar with "Membership Applications", a table (name, email,
submitted, status) and a **Review** button. The prototype has no detail screen, so it is built from
the same components.
**Dependencies:** MEM-001/002, AUTH-001, AUTH-002 (all merged).
Also read `.claude/rules/security.md`, `backend.md`, `database.md`, `frontend.md` and the
application items in `docs/BACKLOG.md`.

## SCOPE
1. `GET` a paged list, newest first, filtered by status, and `GET` one application.
2. `POST` approve and `POST` reject. A decision applies only to an application still open; if
   someone else decided first, the answer is 409 and nothing changes.
3. Migration `0008`: `decided_at`, `decided_by`, `decision_note` on `app.new_membership`.
4. Audit entries for viewing the list, viewing an application, approving and rejecting. Entries hold
   ids and fixed words only, never names, emails or the note. A President or Vice President decision
   is flagged as a backup approval.
5. Pages under `/admin/applications`, server rendered, with a link from `/account` for those who may
   see them. All data and actions go through FastAPI.
6. The detail page marks possible duplicates (same phone, or same first and last name) and says that
   the email address has not been verified.
7. The portal has one sidebar for every officer. It lists only the sections the person's
   permissions allow (an account with several roles gets all of them). Only "Membership
   Applications" exists in this task.

## CONSTRAINTS
- FastAPI checks permission and second factor on every request; pages and links grant nothing.
- Read: `members.read` or `view.all`. Decide: `members.approve` or `approvals.backup`. The current
  `require_permission` needs every listed permission, so an "any of" check is needed, with tests.
- `private, no-store` on every response and page; no applicant data in URLs, logs or browser storage.
  URLs carry the application id only.
- Applicant text is shown as plain text.
- No new dependency and no service-role key.
- Do not modify unrelated modules.

## DECISIONS (owner agreed to all eight, 2026-12-19)

1. **Who sees applications:** Treasurer, Financial Secretary, Secretary, Assistant Secretary,
   President and Vice President. Tech (Super Admin) does not, as ADR-013 says.
2. **Who decides:** Treasurer and Financial Secretary; President and Vice President as a flagged
   backup, at any time.
3. **Request more information:** left for the email provider task, since there is no way to reach the
   applicant from the site. Officers contact them directly meanwhile.
4. **Rejection reason:** required, up to 500 characters, seen by officers only.
5. **Date of birth:** officers see the age, not the date. The server already refuses under-18s.
  
6. **Mistakes:** an approved application can still be rejected until an invitation is sent; a
   rejected person applies again.
7. **Own application:** nobody can decide an application that uses their own sign-in email.
  
8. **Approving before invitations exist:** approval records the decision only. MEM-006 later invites
   the people already approved; until then nobody is told.

## INPUT
```yaml
affected_roles: [TREASURER, SECRETARY, EXECUTIVE]
api_requirements:
  - list and read applications
  - approve and reject, safe against two officers at once
data_requirements:
  - migration 0008 with decision columns
security_requirements:
  - permission and aal2 on every endpoint
  - audit every read and decision
  - no caching, no personal data in logs or URLs
```

## DEFERRED
Invitation (MEM-006), activation (MEM-007), request more information, emails to applicants, the rest
of the Admin Dashboard (counts, other sidebar items), CSV export, retention clean-up and the audit
log viewer.

## ACCEPTANCE CRITERIA
- [x] A signed-out visitor, a member, a Super Admin without another role and an officer without the
      second factor are all refused by the API.
- [x] A permitted officer sees the list and an application; a Secretary cannot approve or reject.
- [x] Approve and reject work once; a second decision gets 409.
- [x] Every read and decision has an audit entry without personal data.
- [x] Rejecting frees the email address to apply again.
- [x] The list and detail pages follow the prototype on desktop and phone.

## VALIDATION
- [x] lint and type checks
- [x] unit and integration tests, including the permission matrix and migration up and down
- [x] browser tests for signed-out redirects and caching
- [ ] manual check locally with a Treasurer test account and its authenticator
- [x] security review
