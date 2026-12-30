# IMP-001 — Bulk import: the shared tool, then members, attendance and dues

Status: all questions answered 2026-12-30 (dues history on hold). Ready to build IMP-001. Not built.

## ROLE
Full-stack implementation agent (database, fastapi, nextjs, testing and security-review skills).
Security review is mandatory: uploads of personal data and money records.

## WHY
The Union has years of paper and Excel records. People enter them one at a time today, which is
slow and error-prone. Owner, 2026-12-29: bulk imports start with **dues and attendance**.
Dues and attendance belong to members, and existing members are not in the system (backlog,
owner decision 2026-12-22), so the members must come first.

## OWNER ANSWERS (2026-12-30)
1. **Order:** members, then attendance, then dues, all built on one shared import tool.
2. **Matching:** member number, else exact name plus email or phone. Nothing is guessed; every
   row that does not match is listed in the preview for an officer to fix in the file.
3. **Dues rule:** an imported dues batch counts only after a different officer approves the whole
   batch; each payment is then marked Imported.
4. **Attendance layout:** a list, one row per member per meeting (columns: member, meeting date,
   status).

## SHAPE OF THE SHARED TOOL (every import follows it)
Upload → **staged** (parsed rows kept as a batch, nothing saved to real tables) → **preview**
(counts, each row's result: ok, will create, will change, rejected with the reason) → officer fixes
the file and uploads again, or → **commit** (all rows are saved in one database transaction, or
none) → the batch is audited and can be undone as a whole while the rules in Q9 allow.
- Whole-file rule: any rejected row blocks the commit, so a half-loaded year can never happen.
- The uploaded file is read in memory and not stored. Parsed rows live in a staging table for
  24 hours, then are purged (they hold personal data).
- Files: `.xlsx` and `.csv`, with a downloadable template for each import.

## SLICES (see ORDER OF WORK below for the final order)
- **IMP-001** the shared tool (staging, preview, commit, undo, audit) plus the **members** import
  (ADM-010b in the backlog).
- **IMP-002** past meetings and registers (ADM-011b).
- **IMP-003** past dues payments (the dues import).
Each slice is its own branch, review and merge.

## ANSWERS TO THE REMAINING QUESTIONS (owner, 2026-12-30: "all recommended" with these changes)
5. **File types and limits:** as recommended (`.xlsx` and `.csv`, template, 2 MB, 5,000 rows).
6. **Members columns:** member number is **not in the file**: existing members have no unique
   numbers, so the system gives each new member the next number (`IU-YYYY-NNNN`, as for approved
   applicants). Columns: first name, last name, email, phone, marital status, status (active or
   inactive), year joined, **birth month and day are optional** (the Union does not have them
   yet), plus the two payment columns in Q7. Existing members are never overwritten. A row
   whose email or phone and exact name already match a member is rejected as a duplicate.
7. **Registration and Superfund:** **blank means unpaid**. If it was paid, the file holds the
   **amount paid** in a "Registration paid" and a "Superfund paid" column. Assumption to confirm
   when reviewing: each amount becomes an ordinary payment marked **Imported**, dated the day of
   the import, and goes into the existing **Approvals queue as pending**, so a different officer
   approves it the same way as any other payment (no new batch-approval mechanism for members).
   The amount cannot be more than what is owed ($50 registration, $100 Superfund).
8. **Invitations:** importing sends nothing and creates no sign-in accounts.
9. **Undo:** a committed batch can be undone as a whole by an officer with the permission, with a
   reason, only while nothing depends on it (no dues, attendance or sign-in link added since). A
   pending imported payment is rejected with the batch; an approved one blocks the undo.
10. **Who runs it:** Secretary for members and attendance, Treasurer for dues; the Tech account
    can run all for now.
11. **Dues history: ON HOLD** until the owner has the details from the Treasurer. Past dues
    payments (IMP-003) wait for that.
12. **Attendance extras:** meetings are created from the dates in the file (title "General
    Meeting", place "Imported"); a date that already has a meeting adds to it; a member already
    marked for that meeting is a rejected row, never overwritten.

## ORDER OF WORK (revised)
1. **IMP-001** the shared tool plus the **members** import (with the Registration and Superfund
   paid columns).
2. **IMP-002** past attendance, next (owner, 2026-12-30).
3. **IMP-003** past dues history, after the Treasurer's details arrive.

## SECURITY AND PRIVACY (to be reviewed)
- New permission(s) for imports in the role map (ADR-013), checked by FastAPI; Next.js guards are
  not the boundary. Staging and commit routes are `no-store`.
- Upload limits and safe parsing (no formulas evaluated, no macros, bounded decompression, no
  external links followed). Cells that start with `=`, `+`, `-` or `@` are treated as text now and
  escaped in any later export.
- Audit rows hold the batch id, counts and who did it, never names, numbers or amounts.
- Row-level rejection reasons are shown to the officer who uploaded only.
- One new dependency is likely (an Excel reader such as `openpyxl`); CSV needs none.
