# AUTH-001 — Sign-in, session and roles

Status: backend slice merged; frontend slice built on `feature/auth-001-frontend` (server-side sign-in, `/login`, `/auth/callback`, `/auth/set-password`, `/account`, sign-out, proxy, Nginx limit). Still to do: applying migration 0007 to UAT, the first Super Admin invitation and the manual UAT sign-in check (each needs the owner's go-ahead). The playbook has no AUTH epic: this task takes the identity groundwork out of MEM-007 (activation and login) and ADM-009 (roles) so that every later task that needs a signed-in user (membership review, the admin content pages, the member portal) can build on it. MEM-007 is then mostly done by this task; ADM-009 (screens for managing roles) stays separate.

## ROLE
Full-stack implementation agent (fastapi, nextjs, database, testing and security-review skills). Security review is mandatory: this task touches Supabase Auth, JWTs, roles and PII.

## TASK
**User story:** As an invited officer, I can accept my invitation, set my password, sign in and sign out, and the platform knows who I am and what role I hold, so that later admin and member screens can be restricted to the right people.

**Goal:** the smallest complete slice of identity: Supabase Auth sign-in on the Next.js side, JWT verification and role lookup in FastAPI, roles stored in our database, and an audited way to give the first Super Admin their role. No admin or member features yet.

## CONTEXT
Read CLAUDE.md, PROJECT_STATE.md, ADR-002, ADR-011 and `.claude/rules/security.md`, `backend.md`, `frontend.md`.
Blueprint v3.5: section 14 (roles and RBAC, MFA expectations), 30.3 to 30.5 (login flow and identity data model: `auth.users` is canonical; `members.auth_user_id`; `roles`, `user_roles`, `audit_logs`; no password hashes or tokens in our tables), 30.7 and 30.8 (API security: valid Supabase access JWT, signature, issuer and audience checks, never expose the service-role key, MFA for privileged roles, positive and negative authorization tests).
Prior work: the Supabase UAT project (FND-004), the `app` schema and its API and migration roles, TLS and the Nginx limits.

## OFFICES, ROLES AND PERMISSIONS (owner-provided 2026-12-17)
The Union has Executives and Members. Access is driven by role, and a role is a bundle of **permissions**. FastAPI checks permissions on every request; the Admin page shows only the tabs a person's permissions allow, and Content Management is one of those tabs.

| Office | Stored role | What it may do |
|---|---|---|
| President, Vice President | EXECUTIVE | Sees everything, **read only**, except that they may **approve as a backup** (decision 4). They never enter records. |
| Treasurer, Financial Secretary | TREASURER | Members' finances, dues management, approval of new members, monthly financial records. |
| Secretary, Assistant Secretary | SECRETARY | Attendance records, Union documents (minutes, constitution), content management (events, gallery, sponsors, site images, news). |
| Tech (developer) | SUPER_ADMIN | Technical administration: role assignment, settings, audit view. No business writes (decision 3). |
| Members | MEMBER | Their own profile and member pages only. |

Seeded now but held by no office: CONTENT_MANAGER (for a future delegate) and ADMIN. The President's limited Super Admin power is a separate role, `ROLE_CONFIRMER` (`roles.confirm` and `audit.read`), held alongside EXECUTIVE; it needs its own role because SUPER_ADMIN also carries `roles.manage` and `settings.manage`. The mapping is recorded in [ADR-013](../../docs/adr/013-offices-roles-permissions.md).

**Initial permissions** (seeded by the migration, so the role-to-permission map is data, not code): `view.all`, `members.read`, `members.approve`, `dues.manage`, `finance.records.manage`, `approvals.backup`, `roles.confirm`, `attendance.manage`, `documents.manage`, `content.manage`, `audit.read`, `roles.manage`, `settings.manage`. The exact list is finalised with the owner; the principle is one permission per kind of write.

**Production-change principles (owner: "don't want multiple users to have access to make changes in production")**
1. Every kind of write belongs to one role. The only overlap is a principal and their deputy (Treasurer/Financial Secretary, Secretary/Assistant Secretary), who hold the same role by the owner's definition. Decision 4 asks whether deputies should be narrower.
2. President and Vice President are read-only apart from the approve-only backup permission, so having more senior officers adds approvers but never people who can enter or change data.
3. System changes (role assignment, settings, deployments, database migrations) are limited to Tech, with MFA, and every one is audited. Deployments and destructive migrations also keep the existing human-approval gate in CLAUDE.md. The Admin page never runs schema or infrastructure changes.
4. Every sensitive write records who did it (append-only `audit_logs`), so even where two people may write, nothing is anonymous.
5. MFA is required for every office with a write permission and for Tech (decision 5).

**Safeguards agreed by the owner (2026-12-17)**
- **One account per person.** An office and its deputy never share a login; the audit log names the person.
- **Enter and approve are different people.** A dues record, monthly financial record or new-member approval entered by the Treasurer is approved by the Financial Secretary, and the other way round. The rule is a shared check (`approver != creator`) built into those tasks (dues, membership approval); AUTH-001 supplies the identity and audit it relies on. Whether the President may approve as a backup is an open owner decision (decision 4).
- **No self-grant.** Nobody can grant a role to themselves. Granting SUPER_ADMIN or a finance role needs a second Super Admin to confirm. Every grant and revoke is audited; alerts to the President and Vice President wait for the email provider (until then they appear in the audit view).
- **Two Super Admins**, held by different trusted officers, each with MFA.
- **Offboarding.** The command-line step gets a `revoke` action, audited like a grant. Removal takes effect at once because roles are read from the database on every request, not from the token. A handover checklist runs at each change of office, and roles are reviewed quarterly.
- **Dashboard and production access.** Supabase Owner and Administrator, GitHub environment reviewers and the Droplet are limited to named people, all with MFA. The Admin page never runs deployments or schema changes.

## SCOPE

**Backend (FastAPI)**
1. JWT verification: validate the bearer token's signature against the project's published signing keys (JWKS), its issuer, audience (`authenticated`), expiry and not-before time, and require a `sub`. Accept only the asymmetric algorithms the project uses; refuse `none` and any HMAC algorithm (algorithm-confusion attack). Cache the keys, refresh them when an unknown key id appears, and limit how often that refresh can happen.
2. Tables in `app` (one Alembic migration): `roles` (seeded: MEMBER, TREASURER, SECRETARY, CONTENT_MANAGER, EXECUTIVE, ADMIN, SUPER_ADMIN), `permissions` and `role_permissions` (seeded from the table above), `user_roles` (`auth_user_id` UUID, role, assigned_by, created_at; one row per role), and an append-only `audit_logs` (who, what, which record by id, when, request id; never personal details). The API role may insert into `audit_logs` but not update or delete.
3. Dependencies for routes: `current_user` (verified token to identity, roles and permissions), `require_permission(...)` (the normal check), and `require_roles(...)`, each with an option `require_mfa=True` that needs the token's `aal` claim to be `aal2`. A missing, malformed or expired token gets 401; a valid token without the role gets 403. Neither response says why in detail.
4. `GET /api/v1/me`: returns the signed-in user's id, email as Supabase reports it, roles and permissions, which the Admin page uses to decide which tabs to show. Nothing else. `Cache-Control: private, no-store`.
5. A small command-line step, `python -m app.bootstrap_roles grant|revoke --auth-user-id <uuid> --role <ROLE>`, for the first Super Admin, a second Super Admin, and emergency removal. It writes an audit entry, refuses to run without an explicit confirmation flag, and is run by a person against UAT or production with the owner's go-ahead. The role assignment screens (ADM-009) later replace it for everyday use, with the no-self-grant and second-Super-Admin rules enforced there.
6. Tests: positive and negative role scenarios; every token fault listed above; the unknown-key refresh limit; `aal2` required and refused; no token or email in logs.

**Frontend (Next.js)**
7. Supabase libraries (`@supabase/ssr` and `@supabase/supabase-js`), used on the **server only**: sign-in, sign-out and session refresh happen in Server Actions, Route Handlers and middleware, with the session in `httpOnly`, `Secure`, `SameSite=Lax` cookies. There is no Supabase client in the browser and nothing in `localStorage`.
8. Pages: `/login` (email and password), `/auth/callback` (accepts the invitation or reset link), `/auth/set-password` (the invited person chooses a password), sign-out, and `/account` showing who you are, from `GET /api/v1/me`. A protected route group redirects visitors who are not signed in to `/login`. These redirects are a convenience; FastAPI is the real boundary.
9. Calls to FastAPI that need identity are made by the Next.js server, which reads the session cookie and forwards the bearer token over the internal network. The browser never holds or sends the access token itself.
10. The header's Login button (inactive until now) opens `/login`. Visual style follows the existing pages; the prototype has no login screen, so a simple form in the Contact page's style needs approval from a screenshot.

**Operations**
11. Owner steps in a runbook: check the project's JWT signing keys (dashboard, JWT Keys; use the asymmetric keys, not the legacy shared secret), set the Site URL and redirect URLs, set a minimum password length of at least 12 (and turn on leaked-password protection if the plan offers it), invite the first Super Admin from the dashboard, and run the bootstrap command.
12. Nginx: a stricter rate limit on `/login` and the auth callbacks (per address), on top of Supabase's own limits.

## CONSTRAINTS
- No service-role (secret) key in this task. Inviting the first Super Admin is done in the Supabase dashboard; the admin invitation adapter is MEM-006.
- No privileged or sensitive tokens in logs, URLs, error bodies or `localStorage`. No Supabase client or token in browser JavaScript.
- `auth.users` stays Supabase's. No password, hash, token or MFA secret in our tables.
- The API role, not the migration role, runs the bootstrap command and everything else at run time.
- No admin or member feature behind the new dependencies yet, apart from `/me`.
- New dependencies need a clear reason: PyJWT with its cryptography support in the backend (verifying JWTs against JWKS is security-critical and should not be hand-written), and the two Supabase packages in the frontend (required by ADR-011).
- FastAPI enforces authorization; the Next.js redirects are not a security boundary.

## DECISIONS TO CONFIRM
1. **Server-side only sessions (proposed)** against calling FastAPI from the browser with a bearer token. Proposed: server-side only, so tokens stay in `httpOnly` cookies and out of JavaScript. The cost is that interactive pages call FastAPI through Next.js on the server, one extra hop.
2. **Offices to roles (proposed above).** President and Vice President as read-only EXECUTIVE; Treasurer and Financial Secretary as TREASURER; Secretary and Assistant Secretary as SECRETARY; Tech as SUPER_ADMIN. This differs from the Blueprint in three places, which the owner accepts or rejects: (a) the Blueprint's Executive sees dashboards and analytics but not financial detail by default, while your President and Vice President see everything read-only; (b) the Blueprint says an Admin or Executive reviews membership applications, while you give new-member approval to the Treasurer and Financial Secretary; (c) the Blueprint gives content to a Content Manager role, which here is a permission held by the Secretary and Assistant Secretary.
3. **What Tech may see and do (decided).** Role assignment, settings and the audit log only. No finance, membership-approval or content writes, and no finance or personal-data screens beyond what is needed to fix the system.
4. **Deputies (decided).** The Financial Secretary and Assistant Secretary hold their principal's role, with their own accounts. Enter and approve are different people (the other of the pair approves). **Decided:** the President and Vice President may approve as a backup, through a separate approve-only permission (`approvals.backup`). It allows approving, never entering, so they stay read-only for everything else. Backup approvals are audited and flagged as backup. The Vice President holds it too, and backup approval is always available and always flagged, because a system cannot tell whether the pair can act.
5. **MFA (decided).** Required for every officer account: President, Vice President, Treasurer, Financial Secretary, Secretary, Assistant Secretary and Tech, as well as Admin and Super Admin (Blueprint 14). The enrolment and step-up screens are a second task (AUTH-002); until it exists no real write endpoint is exposed, and `require_mfa` is proven with test tokens.
6. **Super Admins (decided in principle):** the President and the current Super Admin user (Tech). Each needs a Union-controlled email address and their own authenticator app for AUTH-002. **Decided:** the President's Super Admin power is limited to confirming role grants and revokes and reading the audit log. Changing settings stays with Tech. The safeguards cover the rest: no self-grant, a second Super Admin confirms grants, every grant audited. This needs a narrower permission (`roles.confirm`) alongside the full `roles.manage` and `settings.manage` that Tech holds.
7. **Local development:** the only Supabase project is UAT. Proposed: local sign-in testing uses the UAT project with `http://localhost:3000` added as an allowed redirect, and automated tests never touch it. The alternative, the Supabase local stack in Docker, is heavier and not proposed now.
8. **Site URL and redirect URLs:** `http://localhost:3000` for now; the UAT domain once it exists (FND-008). Invitation and reset emails link to whichever is set, so the UAT domain decision matters before real invitations.
9. **Email:** Supabase's built-in sender is rate-limited and meant for testing. It is enough for a handful of officers; member invitations (MEM-006) need the email provider decision.
10. **Session lifetime:** proposed to keep Supabase's defaults (short-lived access token, refresh on use) and decide inactivity timeouts later.

## UNCERTAINTY
- Whether this project already issues tokens signed with the new asymmetric keys, or still the legacy shared secret. The dashboard's JWT Keys page shows which; the task needs the asymmetric keys (a JWKS address and an `ES256` or `RS256` key). If it is the legacy secret, the owner migrates it first and Claude stops and reports.
- The exact `@supabase/ssr` cookie behaviour in the Next.js 16 version used here; Claude checks the library's current documentation before writing the middleware.
- Automated browser tests cannot sign in to a real Supabase project without storing credentials. Proposed: Playwright covers the redirect to `/login`, form validation, and the signed-out state; a real sign-in is a documented manual check against UAT.

## DEFERRED
- Authenticator-app enrolment and step-up screens (AUTH-002).
- Screens for assigning and removing roles, officer terms and office titles, and the audit viewer (ADM-009, ADM-010).
- Enter-and-approve checks on dues, financial records and membership approval (built with those tasks), grant alerts by email (needs the email provider), and an audit entry when sensitive records are read or exported.
- The Admin page itself. It is built on `/me` permissions: one tab per area the person may use, with Content Management as the group for events, gallery, sponsors, site images and news. The Blueprint's Admin navigation is a flat list, so this grouping is an amendment to the prototype that the owner approves in the Admin page task.
- Inviting members on approval, via the Supabase Admin API (MEM-006).
- Operations that sit outside the application and belong with FND-008: GitHub required reviewers and branch protection for UAT and production, and MFA on the Droplet, Cloudflare and domain accounts.
- Password reset screens beyond what Supabase's own email link needs (a request form can follow).
- Member dashboard and profile (MPR).

## INPUT
``` yaml
affected_roles: [visitor, officer, member]
api_requirements:
  - GET /api/v1/me   # requires a valid Supabase access token
data_requirements:
  - app.roles, app.permissions, app.role_permissions, app.user_roles, app.audit_logs
security_requirements:
  - signature, issuer, audience, expiry, not-before and sub checked; no HMAC or none; keys cached with a rate-limited refresh
  - 401 and 403 answers reveal no detail; tokens and emails never logged
  - sessions in httpOnly cookies; no Supabase client or token in browser JavaScript
  - role grants audited; the bootstrap command needs explicit confirmation
  - authorization by permission; President and Vice President read-only; system changes limited to Tech
```

## OUTPUT
Expected: backend verification, dependencies, migration, `/me`, bootstrap command and tests; Next.js sign-in, callback, set-password, account and sign-out pages, middleware and a server helper for calling FastAPI with the session; unit and Playwright tests with screenshots of the login and account pages; `docs/runbooks/supabase-auth.md`; Nginx limit for the auth routes; updated PROJECT_STATE, README and backlog.

## ACCEPTANCE CRITERIA
- [x] A token with a bad signature, wrong issuer, wrong audience, expired, not yet valid, missing `sub`, `alg: none`, or an HMAC algorithm is refused with 401 and no detail.
- [x] A valid token for a user without the required role gets 403; with it, 200.
- [x] `require_mfa` refuses a token that is not `aal2` and accepts one that is.
- [x] An unknown key id triggers at most one key refresh in a set period.
- [x] `/me` returns only id, email, roles and permissions, with `private, no-store`.
- [x] A permission test matrix passes for every office: President and Vice President are refused on every write permission; Treasurer and Financial Secretary can use finance and approval permissions but not content, attendance or role changes; Secretary and Assistant Secretary can use attendance, documents and content but not finance or role changes; Tech can manage roles and settings but not finance or content; a Member is refused all of them.
- [x] `revoke` removes a role at once: the next request from that person is refused. Grant and revoke each write an audit entry, and the API role can insert into `audit_logs` but not update or delete it.
- [x] The role-to-permission map comes from seeded data, and changing it needs a migration, not a code deploy of scattered checks.
- [ ] The first Super Admin is created through an invitation and the bootstrap command, which writes an audit entry; the command refuses to run without confirmation.
- [ ] An invited person can accept the link, set a password and sign in; signing out clears the session; a protected page redirects a signed-out visitor to `/login`.
- [x] No access or refresh token, or Supabase client, is present in browser JavaScript, `localStorage`, logs, URLs or the frontend bundle. (Checked in the build output: no Supabase code, key name or storage use in the browser files; session cookies are `httpOnly`.)
- [x] The service-role key is not used or present anywhere.
- [ ] Lint, type checks and tests pass; both CI workflows pass; the security review has no critical or high findings.
