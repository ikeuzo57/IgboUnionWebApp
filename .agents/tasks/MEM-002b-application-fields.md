# MEM-002b — Application form: marital status, and birthday without the year

Status: decisions 1-5 agreed 2026-12-22 (6 and 7 taken as agreed); built. Security review, browser suite and the owner's check pending.

## ROLE
Full-stack implementation agent (database, fastapi, nextjs, testing and security-review skills).
Security review is mandatory: it changes personal data that is collected and stored.

## TASK
**User story:** As someone applying to join, I say whether I am single or married, and give my
birthday as a day and month only. As an officer reviewing the application, I see both.

**Goal:** change the public application form (MEM-001/002), the stored application, and the
officers' review pages (MEM-003 to MEM-005) in one small task, before members, dues and
attendance are built on top of them.

## CONTEXT
**Source:** the owner's message of 2026-12-22. Under the Union's constitution dues differ for
single and married members, so marital status must be known from the first application.
**ADR reference:** 003, 007, 008, 010. **UI reference:** the Join Us form (prototype) and the
Admin Portal application pages. **Dependencies:** MEM-001 to MEM-005 (merged).
Today the form asks for a full date of birth and enforces "18 or older" from it; officers see
the age, never the date.

## SCOPE
1. Migration 0012:
   - add `marital_status` (`single` or `married`, with a database check);
   - add `birth_month` and `birth_day` (with checks that they are a real day of that month, so
     29 February is allowed);
   - copy month and day from every existing `date_of_birth`, then drop `date_of_birth`.
2. Public form: a required "Marital status" dropdown (Single, Married), and a "Birthday" made of
   a Month dropdown (January to December) and a Day dropdown (1 to 31), with no year. A required
   checkbox "I confirm I am 18 years of age or older" replaces the age check.
3. API: `POST /api/v1/new_membership` takes `marital_status`, `birth_month`, `birth_day` and
   `confirmed_adult` (must be true); the date of birth field is gone. Impossible days (31 April)
   are refused.
4. Officers' application page: shows "Marital status" and "Birthday" (for example "May 4"); the
   age line goes. Applications from before this change show "Not given" for marital status.
5. Privacy notice wording is updated to name marital status and birthday (day and month), and
   `PRIVACY_NOTICE_VERSION` is raised so each application records which wording was accepted.
6. Tests, API contract and the Join page screenshots are updated.

## CONSTRAINTS
- The year of birth is never asked for or stored. After the migration it cannot be recovered.
- Marital status and birthday are shown only to officers who can already read applications
  (`members.read` or `view.all`), and every read is already audited with ids only.
- Neither value goes into audit entries, logs or error messages.
- Server-side validation is the real check; the form's checks are only a convenience.
- The migration's downgrade restores the columns but cannot restore years of birth (it would
  store a placeholder year), so it is for local test databases only.
- Running this migration on UAT or production needs the owner's go-ahead each time.

## DECISIONS (for the owner)
1. **Birthday as month and day only.** The form uses a Month dropdown and a Day dropdown instead
   of typing "DD/MM", because "03/04" means different things in the US and elsewhere. Say if you
   would rather have one box.
2. **Age check becomes a confirmation tick-box.** Without a year the server can no longer
   prove someone is 18 or older, so the applicant ticks "I confirm I am 18 years of age or
   older". Officers then rely on that statement at review. (The alternative is asking for the
   full date only to check the age and then throwing the year away; I assumed you do not want
   the year asked for at all.)
3. **Existing years are discarded** by the migration (month and day are kept). Only test
   applications exist today, so nothing real is lost.
4. **Marital status has two choices:** Single and Married, as you asked. Divorced, widowed or
   separated people choose the one that applies for dues. Say if the constitution needs more.
5. **Existing test applications** get no marital status ("Not given"); every new application
   must choose one.
6. **Privacy notice:** I will add marital status and birthday (day and month) to the draft
   wording and raise its version number. The executive committee still has to confirm the wording.
7. **Dues differences (single versus married) are not built here.** This task only collects the
   answer. When we build dues (ADM-010) we must decide how a married couple is charged: one
   shared membership or two members, who pays, and what changes if someone marries later.
   Changing someone's marital status after joining needs member editing, which comes with Members.

## DEFERRED
Editing marital status or birthday after submission, spouse linking and households, birthday
lists or greetings, dues rules.

## ACCEPTANCE CRITERIA
- [ ] The form has the marital status dropdown, month and day dropdowns and the age tick-box;
      there is no year and no free date field.
- [ ] A new application without any of them, or with 31 April or 30 February, is refused.
- [ ] 29 February is accepted.
- [ ] Officers see marital status and "Month Day", and no age or year, on the application page.
- [ ] The database has no date-of-birth column afterwards, and existing rows keep month and day.
- [ ] Nothing new appears in audit entries, logs or error messages.
- [ ] The privacy notice names the new items and its version is raised.

## VALIDATION
- [ ] lint and type checks
- [ ] unit and integration tests, including the migration up and down
- [ ] full browser suite and smoke test in the isolated Docker stack (Join screenshots updated)
- [ ] screenshots on desktop and phone
- [ ] manual check by the owner
- [ ] security review
