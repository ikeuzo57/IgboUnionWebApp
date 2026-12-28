# ADM-009 — User Roles: who holds which office

Status: built; browser suite and the owner's check pending. Questions answered 2026-12-27 (every change is confirmed; hand-over action included; search by name, number and email; near-empty pages are fine; 7-day expiry; the Vice President may be a Role Confirmer).

## ROLE
Full-stack implementation agent (database, fastapi, nextjs, testing and security-review skills).
Security review is mandatory: this screen decides who can see and change everything else.

## TASK
**User story (Blueprint, "User Roles & Permissions"):** As the Tech (Super Admin), I can give and
take away an office role for a person from the Admin Portal, so I no longer use the command line.
A second Super Admin (the President, `ROLE_CONFIRMER`) confirms each change before it takes
effect. Every change is audited.

A **hand-over** (owner, 2026-12-27) is one request that takes an office from the outgoing person
and gives it to the incoming person, confirmed once.

**Goal:** replace `python -m app.bootstrap_roles` for day-to-day use with pages and an API, keeping
the same safeguards, and show who holds what. The command stays as the emergency path.

## CONTEXT
- ADR-013 (roles and permissions map) and ADR-009. Roles are rows in `user_roles` (migration
  0007) keyed by the Supabase `auth_user_id`; roles ADD UP per account; officers need the second
  factor (`aal2`).
- `app/modules/auth/service.py` already has `grant_role` / `revoke_role` with audit entries, and
  `bootstrap_roles.py` has the operator rules (an operator must be a current Super Admin and not
  the person being changed; `--break-glass` is the flagged exception).
- ADR-013 safeguards not yet enforced by code: **a second Super Admin confirms grants**, and
  **at least two Super Admins** must remain.
- Members link to a sign-in account through `members.auth_user_id` (set when a member is
  invited, MEM-006, which is on hold). Personal details stay in Supabase Auth and members; the
  roles table holds only ids.

## SCOPE
1. Migration 0017: `app.role_changes` (a change request: kind grant, revoke or hand over, role,
   the target account (and, for a hand over, the outgoing and incoming accounts), reason, requested by and when, status pending / confirmed / rejected / cancelled, decided by
   and when). Permissions `roles.manage` (request) and `roles.confirm` (decide) already exist.
2. API under `/api/v1/admin/roles`: list roles with their permissions and holders; list
   people with accounts (from members) and their roles; request a change; list pending changes;
   confirm, reject, cancel; history of changes.
3. **Rules (in the service, enforced in FastAPI):**
   - A change takes effect only when someone other than the requester confirms it (holding
     `roles.confirm`; the target cannot confirm their own change).
   - Nobody requests or confirms a change for themselves. For a hand over, neither the outgoing
     nor the incoming person may request or confirm it; if the confirmer would be involved, a
     different confirmer is needed.
   - A hand over applies both halves in one transaction (revoke then grant), or neither.
   - Confirmers: at least two people who can confirm (`SUPER_ADMIN` or `ROLE_CONFIRMER` holders)
     must remain once two exist, so a revoke or hand over that would leave fewer is refused.
     The President and the Vice President may both be Role Confirmers (owner, 2026-12-27).
   - A pending request expires after 7 days.
   - Unknown or reserved roles (`ADMIN`) are refused. `MEMBER` is not managed here.
   - A request re-checks everything at confirm time (the person may already hold, or have lost,
     the role).
4. **Pages ("User Roles" section):** the roles and what each allows (read-only table from the
   map), people and their roles, a request form (grant, revoke or hand over; pick a person, role,
   reason), a lookup by member name, member number or email (among members with an account;
   emails are searched in our own members table, not in Supabase Auth), the pending list
   with Confirm / Reject for the confirmer, and the change history.
5. Every request, confirmation, rejection and expiry is audited with ids and fixed words (reasons
   stay in the record only).

## CONSTRAINTS
- Request: `roles.manage` (Super Admin). Decide: `roles.confirm` (Super Admin, President as
  `ROLE_CONFIRMER`). Read: both. All need the second factor. Others are refused.
- FastAPI is the boundary; the pages only hide what the API would refuse.
- The email search never asks Supabase Auth and no secret key is involved; emails are not written
  to audit entries.
- Roles are read from the database on each request, so a confirmed revoke applies at once.
- Pages are never cached; links are not prefetched; no emails, names or phone numbers in audit.
- Two people confirming at once must not apply a change twice (row lock / conditional update).
- No new dependency. The command-line step is kept and keeps its own audit entries.
- Migration downgrade is guarded like earlier ones (it loses change history).

## DECISIONS (my proposals; say if any is wrong)
1. **Two-step changes** (request then confirm) as ADR-013 says, instead of an immediate grant.
2. **Only people with an account appear** (a member linked to a sign-in). Granting an office to a
   member without an account is not possible until invitations (MEM-006) exist.
3. **Expiry after 7 days** for unconfirmed requests.
4. **Nobody changes their own roles** (a revoke of one's own office is requested by someone else).
5. **Role Confirmers:** the President and the Vice President (both hold `roles.confirm` and
   `audit.read`, no settings). ADR-013 wording changes from "President (second Super Admin)" to
   "President and Vice President (Role Confirmers)"; the executive committee still ratifies the ADR.
6. **The command stays** for the first Super Admin and break-glass, unchanged.

## OWNER ANSWERS (2026-12-27)
1. The President confirms every change.
2. A single hand-over action is included in this slice.
3. Search by member name or number, plus lookup by email, among members with an account.
4. Pages that look nearly empty until officers have accounts are fine (test with seeded accounts).
5. Unconfirmed requests expire after 7 days.
6. The Vice President can be a third confirmer (as a Role Confirmer, not a full Super Admin).

## DEFERRED
Per-person permission overrides (not allowed by ADR-009), role scopes and
committee roles, email notices of requests (after Brevo), session revoke on role loss,
reports of who held which office over time.

## ACCEPTANCE CRITERIA
- [ ] The Super Admin can request a grant, revoke or hand over; nothing changes until the other Super Admin
      confirms; the change then applies on the next request.
- [ ] Nobody can request or confirm a change involving themselves; the requester cannot confirm;
      a hand over applies both halves or neither.
- [ ] A change that would leave fewer than two confirmers is refused; an unknown role, `ADMIN` and `MEMBER` are refused.
- [ ] Rejected, cancelled and expired requests change nothing; two confirmations at once apply once.
- [ ] Only Super Admin, the President and the Vice President (Role Confirmer) open the pages; other officers, members and officers
      without the second factor are refused by the API.
- [ ] Every step has an audit entry with ids and fixed words only.
- [ ] The command-line step still works and its audit entries still appear.

## VALIDATION
- [ ] lint and type checks
- [ ] unit and integration tests, including the permission matrix, the self-change and
      last-Super-Admin rules, concurrency, expiry and the migration (up and down on an empty database)
- [ ] full browser suite and smoke test in the isolated Docker stack
- [ ] screenshots on desktop and phone
- [ ] manual check by the owner
- [ ] security review
