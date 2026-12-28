# ADM-009 — User Roles: who holds which office

Status: drafted 2026-12-27; questions for the owner below.

## ROLE
Full-stack implementation agent (database, fastapi, nextjs, testing and security-review skills).
Security review is mandatory: this screen decides who can see and change everything else.

## TASK
**User story (Blueprint, "User Roles & Permissions"):** As the Tech (Super Admin), I can give and
take away an office role for a person from the Admin Portal, so I no longer use the command line.
A second Super Admin (the President, `ROLE_CONFIRMER`) confirms each change before it takes
effect. Every change is audited.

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
1. Migration 0017: `app.role_changes` (a change request: target account, role, grant or revoke,
   reason, requested by and when, status pending / confirmed / rejected / cancelled, decided by
   and when). Permissions `roles.manage` (request) and `roles.confirm` (decide) already exist.
2. API under `/api/v1/admin/roles`: list roles with their permissions and holders; list
   people with accounts (from members) and their roles; request a change; list pending changes;
   confirm, reject, cancel; history of changes.
3. **Rules (in the service, enforced in FastAPI):**
   - A change takes effect only when someone other than the requester confirms it (holding
     `roles.confirm`; the target cannot confirm their own change).
   - Nobody requests or confirms a change for themselves.
   - The last two Super Admins cannot be revoked (at least two must remain once two exist).
   - A pending request expires after 7 days.
   - Unknown or reserved roles (`ADMIN`) are refused. `MEMBER` is not managed here.
   - A request re-checks everything at confirm time (the person may already hold, or have lost,
     the role).
4. **Pages ("User Roles" section):** the roles and what each allows (read-only table from the
   map), people and their roles, a request form (pick a person, role, reason), the pending list
   with Confirm / Reject for the confirmer, and the change history.
5. Every request, confirmation, rejection and expiry is audited with ids and fixed words (reasons
   stay in the record only).

## CONSTRAINTS
- Request: `roles.manage` (Super Admin). Decide: `roles.confirm` (Super Admin, President as
  `ROLE_CONFIRMER`). Read: both. All need the second factor. Others are refused.
- FastAPI is the boundary; the pages only hide what the API would refuse.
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
4. **Revoking your own office is allowed** only through the same two-step flow, never alone,
   except that nobody may revoke the last two Super Admins.
5. **The command stays** for the first Super Admin and break-glass, unchanged.

## QUESTIONS FOR THE OWNER
1. Must the President (second Super Admin) confirm **every** change (including a Treasurer
   handing over to a new Treasurer), or only changes to Super Admin and Confirmer roles?
   I propose every change.
2. Handover: when an office changes hands (new Treasurer), do you want a single "hand over"
   action (revoke the old holder and grant the new one together, confirmed once)? I propose
   **not in this slice**: two requests.
3. How should I find a person? I propose a search by member name or number among members who
   have an account. Is that enough until invitations exist?
4. Since the owner's own account may be the only one so far, is it fine that the screens are
   usable but nearly empty until officers get accounts (needs MEM-006)? Local testing will use
   seeded test accounts.
5. 7 days to expiry: right?

## DEFERRED
Hand-over action, per-person permission overrides (not allowed by ADR-009), role scopes and
committee roles, email notices of requests (after Brevo), session revoke on role loss,
reports of who held which office over time.

## ACCEPTANCE CRITERIA
- [ ] The Super Admin can request a grant or revoke; nothing changes until the other Super Admin
      confirms; the change then applies on the next request.
- [ ] Nobody can request or confirm a change for themselves; the requester cannot confirm.
- [ ] The last two Super Admins cannot be revoked; an unknown role, `ADMIN` and `MEMBER` are refused.
- [ ] Rejected, cancelled and expired requests change nothing; two confirmations at once apply once.
- [ ] Only Super Admin and the President open the pages; other officers, members and officers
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
