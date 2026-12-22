# MEM-007 — Members: the member record and the Members page

Status: decisions 1-9 agreed 2026-12-22 and 10 changed to "individual members only"; built. Security review, browser suite and the owner's check pending.

## ROLE
Full-stack implementation agent (database, fastapi, nextjs, testing and security-review skills).
Security review is mandatory: member personal data, status changes, and a change to the
approval transaction.

## TASK
**User story:** As an officer, when I approve a membership application the person becomes a
member on record, and I can find members, open their record, correct their marital status and
mark them inactive or active, so that dues and attendance can later be kept against real members.

**Goal:** the `members` table, automatic creation at approval, and a Members page. Dues (ADM-010)
and Attendance (ADM-011) are separate tasks that build on this one.

## CONTEXT
**Blueprint reference:** v3.5 `members` (id, user_id, member_no, status, joined_at), "Membership
application is separate from Member activation", `GET /members`.
**Owner's note (2026-12-22):** under the constitution dues differ for single and married
members, so a member's marital status must be on the member record and correctable.
**ADR reference:** 003, 007, 008, 010, 013 (permissions as built: `members.read`,
`members.approve`, `approvals.backup`, `view.all`).
**Dependencies:** MEM-003 to MEM-005 (application review) and MEM-002b (marital status, birthday).
The invitation and account activation (MEM-006, Brevo) are on hold, so a member has no sign-in
account yet.

## SCOPE
1. Migration 0013: table `app.members` (id, application_id unique, member_no unique, first name,
   last name, email, phone, marital_status, birth_month, birth_day, status, auth_user_id nullable
   unique, joined_at, created_at, updated_at) and a database sequence for member numbers.
2. Approving an application creates its member in the same transaction (once only: approving
   twice cannot make two members). The audit entry names the new member's id.
3. A data step in the migration gives every already-approved application its member record.
4. Rejecting an application that was already approved marks its member Inactive (audited).
5. API: list members (search by name or email, filter by status, newest first, paged), read one,
   change status (Inactive/Active) and change marital status (Single/Married), each with a
   required note and the out-of-date check.
6. Admin Portal "Members" section: list with search and status filter (showing marital status),
   detail page showing the record (marital status, birthday as month and day, and "Portal account:
   not yet activated" while there is no sign-in account), and the two change buttons.
7. The Home page "Members" figure counts active members (it is a placeholder today).

## CONSTRAINTS
- Read: `members.read` or `view.all`. Change status or marital status: `members.approve` or
  `approvals.backup` (the same pairing as approving applications; the backup use is flagged in
  the audit entry). All need the second factor.
- There is no year of birth anywhere (MEM-002b). The birthday is shown only on the member's own
  page; marital status also shows in the list (so a missing one is easy to spot). Neither is in
  any export or public answer. Phone and email are
  shown; every read is audited (ids only, as for applications).
- An officer cannot change their own member record.
- Each change is a single conditional update (two officers acting at once: only the first
  succeeds), audited with ids and fixed words only. The note and the marital status values are
  never written to the audit log, only "marital status changed". The required note is kept in an
  officer-only history on the member's page (`app.member_changes`).
- A member whose application was rejected cannot be made Active again.
- Search words never reach the audit log or the web server and API access logs (no query strings
  are logged).
- No member can be created or deleted by hand, and none is ever deleted.
- Member numbers come from a database sequence, so two approvals at once cannot clash.
- Applications from before MEM-002b have no marital status; their members show "Not given" until
  an officer sets it. Dues will need it, so the Members page must make that gap easy to see.

## DECISIONS (for the owner)
1. **A member is created automatically at approval,** in the same step. Inviting them to sign in
   is a later, separate step (MEM-006, on hold). Until then the member shows "Portal account:
   not yet activated".
2. **Member number format:** `IU-2026-0001`, that is "IU", the year of approval and a four-digit
   counter that keeps counting across years. Say if you want another format. (Still open.)
3. **Two statuses only:** Active and Inactive. Whether they have signed in before is shown
   separately and does not change their status. New members start Active, so dues and
   attendance can include them before invitations exist.
4. **Rejecting after approval:** the application becomes Rejected and the member Inactive; the
   record stays, nothing is deleted.
5. **Who can do what:** the Treasurer, Secretary and (read-only) the President and Vice President
   see members; the Treasurer, or the President or Vice President as a flagged backup, can mark a
   member Inactive or Active and **correct their marital status**, each with a note. The
   Secretary can only read. (Marital status can change after joining, and it changes what the
   member owes, so it belongs with the officers who handle dues.)
6. **What is copied from the application:** first and last name, email, phone, **marital status
   and birthday (month and day)**. Not "how they heard". The application stays as the original
   record; later corrections change the member only.
7. **Existing approvals are backfilled** by the migration (only test data today); their marital
   status shows "Not given" until set.
8. **Home page figure:** "Members" becomes the live number of active members instead of the
   placeholder.
9. **Not in this task:** editing names, phone, email or birthday, addresses, households and
   spouses, the member directory, board positions and committees.
10. **Individual members only** (owner, 2026-12-22): every member is one person with their own
   record and their own dues. A married couple is two members. No household or spouse link is
   planned.

## DEFERRED
Editing other member details, profiles, privacy preferences and the member directory, board
positions and committees, membership status history beyond the audit log, bulk import of members,
member self-service, invitations (MEM-006), dues (ADM-010), attendance (ADM-011).

## ACCEPTANCE CRITERIA
- [ ] Approving an application makes exactly one member with the next number, copying marital
      status and birthday; approving again or at the same time makes no second one.
- [ ] Rejecting an approved application marks the member Inactive.
- [ ] Officers with the right permissions list, search, filter, open and (where allowed) change
      the status and marital status of members; everyone else is refused.
- [ ] An officer cannot change their own record; a stale screen cannot overwrite a newer change.
- [ ] No year of birth or "how they heard" appears in any members answer.
- [ ] Every read and change has an audit entry holding no personal data (no marital status value,
      no birthday, no note).
- [ ] Existing approved applications get members from the migration, and the migration can be
      reversed in a test database.
- [ ] The Home page Members figure counts active members.

## VALIDATION
- [ ] lint and type checks
- [ ] unit and integration tests, including the migration up and down and concurrent approval
- [ ] full browser suite and smoke test in the isolated Docker stack
- [ ] screenshots on desktop and phone
- [ ] manual check by the owner
- [ ] security review
