# ADM-011 — Attendance: meetings and who came

Status: questions answered 2026-12-26 (general meetings only; Excused kept; late counts as Present; counts only; past meetings allowed; bulk insert later). built; browser suite and the owner's check pending.

## ROLE
Full-stack implementation agent (database, fastapi, nextjs, testing and security-review skills).
Security review is mandatory: this is a record of members' participation and the Union's minutes
of who attended.

## TASK
**User story (Blueprint US-005):** As the Secretary, I can record attendance for a meeting. Only
eligible members appear; each attendance status is saved with a time and who recorded it; changes
keep their history.

**Goal:** the first slice of attendance: meetings, a register for each meeting, corrections that
keep history, a yearly count per member, and the pages to run it. The member's own "My attendance"
page, reports and exports, and QR or self check-in are later tasks.

## CONTEXT
- The Union meets monthly, in person (owner, 2026-12-23). The Secretary and Assistant Secretary
  take the register (ADR-013: `attendance.manage` belongs to the `SECRETARY` role).
- MEM-007 gives us real members (individuals, with an `active` or `inactive` status) so attendance
  is kept against member records, not sign-in accounts. Members who have not been invited yet
  (MEM-006 is on hold) can still be marked.
- **Blueprint v3.5:** `meetings` (title, type, starts_at, location), `attendance_records`
  (meeting, member, status, recorded_at), `attendance_adjustments` (old status, new status,
  reason); attendance is unique per meeting and member.
- This is separate from event attendance (events are public activities); events are not changed.
- Existing pre-platform history is not imported here; a later import can bring it.

## SCOPE
1. Migration 0015: `app.meetings` and `app.attendance_records`, plus
   `app.attendance_adjustments` (old status, new status, reason, who, when). Permissions come
   from the existing role map (no new permission needed).
2. **Meetings:** the Secretary creates a meeting with a title, a date and time, and a place. A meeting can be edited until its
   register is taken and cancelled with a reason; it is never deleted.
3. **The register for a meeting:** a list of the active members with one choice each: Present,
   Absent or Excused. A search box finds a member by name or member number. The Secretary can
   save the whole register in one step and come back to complete or fix it later. Each saved
   status records the time and who recorded it.
4. **Corrections keep history:** changing a saved status needs a short reason and writes an
   adjustment row (old status, new status, reason, who, when). Nothing is deleted.
5. **Counts (owner, 2026-12-26):** the Union holds **10 meetings a year, February to November**.
   A member's yearly count reads **attended / 10** (for example 7/10), with their **Excused** and
   **Absent** counts shown beside it, and the list of meetings with the status for each. The 10 is a
   setting in code (like the dues rates), so it can change by a reviewed edit. A meeting without a
   register yet is not counted as absent. Only Present counts as attended. The
   Attendance list shows each member's count for the year and a filter for members who attended
   fewer than a number the Secretary enters.
6. **Pages in the Admin Portal ("Attendance"):** the list of meetings (upcoming and past), a
   meeting page with the register, a members view with yearly counts, and a member's attendance
   page with the meeting-by-meeting history.
7. Every meeting change, register save and correction is audited with ids and fixed words only.

## CONSTRAINTS
- Writing (create or edit a meeting, take or correct a register): `attendance.manage` (Secretary
  and Assistant Secretary). Reading: `attendance.manage` and `view.all` (the President and Vice
  President read only; `members.read` alone is not enough). The Treasurer and Content Manager see
  nothing here. All need the second factor.
- Authorization is enforced in FastAPI; the pages are not the boundary.
- A member can have one status per meeting (unique on meeting and member); two people saving at
  once cannot create duplicates.
- Only active members appear on a new register. An inactive member who already has a record keeps
  it and still shows in that meeting's history.
- A register can only be taken for a meeting whose date has started (no marking people present
  for a future meeting).
- Attendance history is never overwritten or deleted: statuses change only through an adjustment
  with a reason, enforced in the database like the dues records.
- Audit entries hold ids and fixed words (meeting id, member id, old and new status); reasons and
  titles live in the records only. Pages are never cached and links are not prefetched. Every
  read of a member's attendance is audited (ids only).
- No email, no QR, no location data are collected.

## DECISIONS (my proposals; say if any is wrong)
1. **Three statuses:** Present, Absent, Excused. (Blueprint only says "status".)
2. **Meetings are created by the Secretary,** not auto-generated each month.
3. **General meetings only for now** (owner). There is no meeting type yet; executive meetings
   (officers only) are added later if wanted.
4. **A member's inactive status** stops them appearing on new registers but never removes history.
5. **First slice only:** no self check-in, no QR codes, no member-facing page (that follows
   MEM-006), no reports or exports, no reminders.
6. **Dues are not linked** to attendance (no fines, no penalties here).

## QUESTIONS FOR THE OWNER
1. **Excused (owner: yes, keep it):** do you want a third status "Excused" (counted neither for nor against), or only
   Present and Absent?
2. **Executive meetings (owner: start with General meetings; executive is not a priority):** should the register for an executive meeting list only the officers
   (people holding an office role), or all members like a general meeting? I assume **all active
   members for general and special meetings, and only officers for executive meetings**. Officers
   are found from their roles, which need a linked sign-in account; until officers are linked, an
   executive register would be empty. Would you rather start with general meetings only and add
   executive meetings later?
3. **Late arrivals (owner: yes, simply Present):** is a member who arrives late simply Present?
4. **Quorum and the count (owner: counts only):** do you want a minimum attendance rule (for example, active only if
   they attended X meetings a year) shown or enforced? I propose to **show counts only** and not
   enforce anything.
5. **Back-dated meetings (owner: yes):** may the Secretary add a past meeting and take its register afterwards
   (for example, the register was kept on paper)? I assume **yes**, with the real meeting date.
6. **Who sees it (owner: right):** the President and Vice President read attendance; the Treasurer does not.
   Is that right?

## DEFERRED
Bulk Excel/CSV insert of past meetings and registers by the Admin (ADM-011b; the owner plans to
load paper history this way, staged and checked before anything is saved), executive meetings,
The member's own "My attendance" page (after MEM-006), self check-in or QR, reports and exports,
agendas and minutes (documents), meeting reminders, importing the paper history, event attendance.

## ACCEPTANCE CRITERIA
- [ ] The Secretary can create a meeting and take its register for the active members; each status
      is saved with the time and the person who recorded it.
- [ ] A second save of the same member for the same meeting changes nothing but goes through an
      adjustment with a reason; the history shows old and new status.
- [ ] A member's yearly count reads attended out of 10, with Excused and Absent counts beside it,
      and the meeting-by-meeting list matches.
- [ ] A future meeting cannot have a register taken; an inactive member does not appear on a new
      register but keeps old records.
- [ ] Only attendance and read-only officers can open the pages; the Treasurer, Content Manager
      and members are refused; officers without the second factor are refused.
- [ ] Attendance records cannot be edited or deleted in the database except through the one
      adjustment step.
- [ ] Every change has an audit entry holding no titles, reasons or names.

## VALIDATION
- [ ] lint and type checks
- [ ] unit and integration tests, including the register, adjustments, counts, the permission
      matrix and the migration (upgrade and downgrade on an empty database)
- [ ] full browser suite and smoke test in the isolated Docker stack
- [ ] screenshots on desktop and phone
- [ ] manual check by the owner
- [ ] security review
