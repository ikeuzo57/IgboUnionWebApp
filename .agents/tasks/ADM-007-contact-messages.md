# ADM-007 — Contact Messages inbox

Status: decisions agreed 2026-12-21; built. Security review, browser suite and the owner's check pending.

## ROLE
Full-stack implementation agent (fastapi, nextjs, testing and security-review skills). Security
review is mandatory: the messages are personal data written by the public.

## TASK
**User story:** As the Secretary, I can read the messages visitors send through the Contact page,
mark them read and archive them, so that no member or visitor goes unanswered.

**Goal:** an inbox in the Admin Portal over the existing `app.contact_messages` table.

## CONTEXT
**Blueprint reference:** v3.5 `contact_messages` (id, name, email, subject, message, status).
**ADR reference:** 003, 007, 008, 010, 013.
**UI reference:** the Admin Portal pages built so far (list with views, detail page, notices).
**Dependencies:** PUB-007 (the table and the public form) and the audit log (exists).
Messages are read from the database only today; nobody is told when one arrives (email is on hold with Brevo).

## SCOPE
1. A new permission `messages.manage`, granted to SECRETARY and EXECUTIVE (migration 0011 adds it and the grants).
2. API, all behind `messages.manage` and the second factor:
   - list by view (New, Read, Archived, All), newest first, paged;
   - read one message (opening it marks a New message Read and records who read it);
   - archive, and move back to New or Read.
3. Admin Portal "Contact Messages" section: list with sender, subject, date and a New badge;
   detail page with the full text shown as plain text, buttons Archive / Mark as new, and a
   "Reply by email" link that opens the officer's own mail program (`mailto:` the sender).
4. The Portal home shows how many messages are New.
5. No sending of email from the platform, no replies stored, no deletion.

## CONSTRAINTS
- Every read and every status change is audited, with ids and fixed words only: never the
  sender's name, email address or text.
- Message text is shown as plain text only (never as HTML); the page is never cached
  (`private, no-store` already applies to `/admin`).
- Reading changes data (marks Read), so the links are `prefetch={false}` and the read is a POST,
  not a GET that browsers or link scanners could trigger.
- Same out-of-date check as other changes.
- `view.all` alone does not open the inbox: these are private messages. The executive holds `messages.manage` as well.

## DECISIONS (for the owner)
1. **Who reads:** the Secretary, President and Vice President, through a new permission
   `messages.manage` (the owner added the President and Vice President on 2026-12-21). The
   Content Manager and Treasurer do not see messages. This is the one thing besides backup
   approval that the executive may change: they can open, archive and restore messages.
2. **"Read by" record:** the audit log records who opened and who archived each message, with the
   time. The message itself stores only its status. (This settles the open question in the backlog.)
3. **Opening marks it Read:** yes, automatically, by a POST when the detail page opens. Officers
   can mark it New again.
4. **Reply:** a "Reply by email" link opens the officer's own mail program. The platform sends
   nothing until email is set up.
5. **Retention:** still undecided by the executive committee (12 months proposed). This task does
   not delete anything; archived messages stay.
6. **Notification:** none yet. Until email arrives, the New count on the Portal home is the only
   signal, so someone must look.

## DEFERRED
Search, replies stored in the platform, email notification, deleting, retention job, spam rules.

## ACCEPTANCE CRITERIA
- [ ] The Secretary, President and Vice President list, open, archive and un-archive messages.
- [ ] Anyone else (including the Treasurer, Content Manager, members and signed-out visitors) is refused.
- [ ] Officers without the second factor are refused.
- [ ] Opening a New message marks it Read exactly once; every read and change has an audit entry
      holding no personal data.
- [ ] Message text cannot run as HTML.
- [ ] The Portal home shows the New count.

## VALIDATION
- [ ] lint and type checks
- [ ] unit and integration tests, including the migration up and down
- [ ] full browser suite and smoke test in the isolated Docker stack
- [ ] screenshots on desktop and phone
- [ ] manual check by the owner
- [ ] security review
