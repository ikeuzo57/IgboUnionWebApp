# ADM-010 — Dues: what members owe and what they have paid

Status: all questions answered 2026-12-23 (second approval for recorded payments; first-year dues from the joining month; calendar year; registration exactly $50, the member says where any extra goes); built. Security review, browser suite and the owner's check pending.

## ROLE
Full-stack implementation agent (database, fastapi, nextjs, testing and security-review skills).
Security review is mandatory: this is the Union's money and members' financial records.

## TASK
**User story:** As the Treasurer or Financial Secretary, I can record what a member pays and see,
for each member, how much they owe against how much they have paid, so that the Union's books are
right and members always know where they stand.

**Goal:** the first slice of dues: the charges, a yearly balance for every member that carries
forward, payments recorded by officers, corrections, and the pages to run it. Bulk import,
reports and exports, and the member's own page are later tasks.

## CONTEXT
**How joining works (owner, 2026-12-23):** a person submits their intent to join online, comes in
person to a monthly meeting (the email telling them so waits for MEM-006) and meets the Treasurer
or Financial Secretary, who presents them. Only the **$50 registration fee** is needed to be
approved; the Superfund and the dues can be paid then or later.

**The charges (owner):**

| Charge | Amount | Notes |
|---|---|---|
| Registration | $50, once | required to be approved |
| Superfund | $100, once | optional at approval; balance shows until paid |
| Dues, single | $100 a year ($100 / 12 a month) | |
| Dues, married | $150 a year ($12.50 a month) | |

Members are individuals, each with their own record and dues; the rate follows the member's
marital status.

**How balances work (owner):** members pay in bulk and want one answer: how much they owe against
how much they have paid for the year. Whatever is paid is counted as paid and reduces the balance
owed. **Nothing is written off or reset at year end: what is owed rolls over to the next year,**
and extra money paid carries forward as credit. There is no month-by-month checking or arrears.
The entitled officers and the member can see the balances (the member's own page follows MEM-006).

**Blueprint:** v3.5 section 15; corrections are new records, never overwrites; duplicate warnings.
**ADR-013:** the Treasurer and Financial Secretary share the `TREASURER` role (`dues.manage`); the
President and Vice President read everything (`view.all`).
**Dependencies:** MEM-007 (members, marital status). Money is only recorded: nothing is charged
online.

## SCOPE
1. Migration 0014: charges (obligations: what each member owes), payments, and payment lines
   (which charge each part of a payment went to). Amounts are whole cents.
2. **Approval step with three inputs.** Approving an application now asks for:
   - **Registration, required:** $50.00, with the date received, method (cash, check, Zelle,
     bank transfer or other) and an optional reference;
   - **Superfund, optional:** any amount from $0 up to what is still owed ($100);
   - **Dues, optional:** any amount from $0.
   Approving creates the member, their Registration and Superfund obligations, their dues for the
   current year, and one payment holding the amounts entered. **That payment counts at once: no
   second officer approves it** (owner). Any extra money the member hands over goes in the
   Superfund or dues box, as the member says.
3. **Yearly dues.** A member's dues for a year are the monthly amounts from the month they joined
   to December (a full year for anyone who joined earlier): single $8.33 a month and married
   $12.50 a month, with December adjusted so a full year is exactly $100.00 and $150.00. Approval
   creates the current year; the Treasurer presses "Generate dues for <year>" each January to add
   the year for every active member who lacks it. Members with no marital status are skipped and
   listed. The rate is fixed when the year is created.
4. **Record a payment (any time after approval):** member, date received, method, optional
   reference, and amounts for Superfund and for dues (Registration too if it is somehow unpaid).
   The server stamps the time and records who entered it. A warning shows if the same member has a
   payment of the same total with the same reference or on the same day, and it can be recorded
   anyway after confirming. **A payment recorded this way is Pending until a different officer
   approves it (owner, 2026-12-23).** The other holder of the Treasurer role approves or rejects it;
   the President or Vice President can approve only as a flagged backup. Only approved payments
   count; pending ones are shown separately.
5. **Balances, from one answer:** for a member, Registration, Superfund and dues each show owed,
   paid and balance; dues also show a row for every year (owed, paid, balance) with what is
   carried forward from earlier years and any credit. Dues paid are applied to the oldest unpaid
   year first. A payment of more than is owed becomes credit that reduces later years.
6. **Corrections:** a payment is never edited or deleted. A mistake is reversed with a reason; the
   reversal is Pending until a different officer approves it (the payment still counts until
   then), and the right payment is entered again.
   An approval queue lists pending payments and reversals for the second officer.
7. **Pages in the Admin Portal ("Dues"):** a list of members with their Registration, Superfund
   and dues balances, and the year's owed and paid, with search and a filter for "owes something";
   a member's dues page (the balances, yearly table, payments, Record payment, Reverse); the
   Generate button with its skipped-members list.
8. Every payment, reversal and generation is audited with ids and fixed words only.

## CONSTRAINTS
- Entering, reversing and generating: `dues.manage` (Treasurer, Financial Secretary). Approving a
  recorded payment or reversal: `dues.manage` held by a different person than the one who entered
  it, or `approvals.backup` (flagged in the audit entry). Reading: `dues.manage` or `view.all`
  (President and Vice President). The Secretary and Content Manager see nothing. All need the
  second factor.
- The server checks that the approver is never the creator, on every approval and reversal, and a
  payment can be decided only once (single conditional update).
- Financial history is never overwritten: no edit and no delete of a payment or obligation;
  corrections are new records pointing at the old one.
- Amounts are whole cents in a database integer, never floating point. One currency (USD).
- Registration is exactly $50.00 and cannot be overpaid; the Superfund cannot be paid beyond its
  $100; dues may exceed what is owed (credit).
- A payment is made in one transaction with its lines; two officers recording at once cannot
  double-count (balances are computed from the records, never stored).
- An obligation keeps the amount it was created with, even if the rate or the member's marital
  status changes later.
- Audit entries hold ids and fixed words; amounts, references and reasons live in the dues
  records only. Dues pages are never cached, links are not prefetched, every read of a member's
  dues is audited (ids only).
- Nothing here sends money, reads a bank, or emails anyone.

## ANSWERS FROM THE OWNER (2026-12-23)
1. Second approval **is** set for recorded payments (the payment taken at approval counts at once).
2. First-year dues: from the month the member joins to December, the full year from the next
   January.
3. The dues year is the calendar year.
4. Registration is exactly $50; any extra goes in the Superfund or dues box, as the member says.
Rounding for single members was agreed: January to November $8.33 and December $8.37, so a full
year is exactly $100.00. Note this makes someone joining in September owe $8.33 x 3 + $8.37 =
**$33.36** (the $33.32 in an earlier draft ignored the December adjustment).

## EARLIER QUESTIONS (answered above)
1. **No second approval, for every payment?** You said no second-level approval for the $50. The
   ADR-013 rule you set earlier was that whoever enters a financial record is not the person who
   approves it. I have written this task with **no second approval for any dues payment** (a
   payment counts the moment an officer records it). The checks that remain: every payment and
   reversal is audited with who did it and when; nothing can be edited or deleted, only reversed
   with a reason; the President and Vice President can read everything. The risk is that one
   officer could record a wrong or false payment without a second person seeing it first. Is
   "no second approval for any payment" what you want, or only for the $50 at approval (with
   later payments still needing a second officer)?
2. **First-year dues for a new member.** From the month they join to December.
3. **The year.** I assume the dues year is the calendar year, January to December. Right?

## DECISIONS (my proposals; say if any is wrong)
1. **First slice only:** the charges, yearly balances with carry-forward, payments, corrections.
   Bulk import (ADM-010b), reports and exports, and the member's own page come after.
2. **Registration is exactly $50 and required to approve.** Anything extra paid at the meeting goes
   in the Superfund or dues box.
3. **Existing members** loaded later by bulk import: their Registration and Superfund count as
   paid (owner agreed; the owner will check with the Treasurer whether everyone is up to date on
   the Superfund, and the import can mark exceptions).
4. **Inactive members** get no new yearly dues, but what they already owe stays visible.
5. **The rates are changed by a reviewed migration at first,** not an edit screen.
6. **Join page wording:** after applying, the confirmation says people will be asked to attend a
   monthly meeting in person to meet the Treasurer or Financial Secretary (the email waits for
   MEM-006). A small text change that ships with the fees.

## DEFERRED
The member's own "My dues" page (after MEM-006, because a member must be linked to their sign-in
account), bulk Excel/CSV import, reports and exports, receipts, reminders and the meeting email,
online payment, refunds, waiving a fee, an edit screen for the rates, collection dashboards.

## ACCEPTANCE CRITERIA
- [ ] Approving an application requires the $50 registration (with method and date) and accepts an
      optional Superfund and dues amount; it creates the member, their obligations and the payment
      in one step, with nothing owed beyond what was not paid.
- [ ] A member's balances add up to the cent: Registration, Superfund, dues by year, carried forward
      and credit; paying in bulk reduces the oldest year first and any excess becomes credit.
- [ ] A full year of single dues is exactly $100.00 and of married dues exactly $150.00; a member
      who joins in September owes only September to December ($33.36 single, $50.00 married).
- [ ] Generating a year adds the missing members only and lists those with no marital status.
- [ ] Recording a payment later works for Superfund and dues; a duplicate warning shows.
- [ ] A payment recorded after approval is Pending; a different officer approves it (the same
      person cannot); only approved payments reduce what is owed.
- [ ] A mistake is reversed with a reason, approved by another officer; nothing is edited or deleted.
- [ ] Everyone without the right permission, and officers without the second factor, are refused;
      the Secretary and Content Manager cannot see dues; the President and Vice President read only.
- [ ] Every payment, reversal and generation has an audit entry holding no names or amounts.
- [ ] The Join confirmation mentions the in-person monthly meeting.

## VALIDATION
- [ ] lint and type checks
- [ ] unit and integration tests, including money arithmetic, rollover, and the migration
- [ ] full browser suite and smoke test in the isolated Docker stack
- [ ] screenshots on desktop and phone
- [ ] manual check by the owner
- [ ] security review
