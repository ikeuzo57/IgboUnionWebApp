# AUTH-002 — Second sign-in step (authenticator app)

Status: merged to `uat` and `main`, CI green; owner checked setup and sign-in with a real authenticator app.
Still unchecked by hand: adding and removing a backup authenticator. Follows AUTH-001, which already makes FastAPI refuse every
officer permission until the sign-in token says a second factor was passed (`aal2`).

## ROLE
Full-stack implementation agent (nextjs, fastapi, testing and security-review skills). Security
review is mandatory: this task handles authentication secrets.

## TASK
**User story:** As an officer, I can set up an authenticator app and enter its six-digit code when I
sign in, so that my role's permissions work and a stolen password alone is not enough.

**Goal:** the smallest complete slice: enrol, verify at sign-in, see the status, add a backup
authenticator and remove one. Uses Supabase Auth's TOTP factor; we store no codes or secrets.

## CONTEXT
Read CLAUDE.md, PROJECT_STATE.md, ADR-011, ADR-013, AUTH-001, `docs/runbooks/supabase-auth.md`,
`.claude/rules/security.md` and `frontend.md`. Blueprint v3.5 section 14 (MFA for privileged roles).

## SCOPE
1. After a correct password, someone who has an authenticator goes to `/auth/verify-code` and
   enters the code before reaching the page they asked for.
2. An officer without one is taken to `/auth/enrol` after sign-in: QR code, the setup key as text
   (for those who cannot scan), and a code to confirm. Unfinished enrolments are cleared first.
3. `/account` shows whether the second step is set up, and lets the person add a backup
   authenticator or remove one. Both need a session that has already passed the second step, and
   an officer cannot remove their last authenticator.
4. All of it runs on the Next.js server (server actions), as in AUTH-001: no Supabase client or
   token in the browser, session cookies `httpOnly`.
5. Proxy and Nginx cover the new routes: signed-in only, `private, no-store`, rate limited.
6. Runbook: enrolment, the lost-phone procedure, and the order for appointing an officer.

## CONSTRAINTS
- The setup key and QR code are secrets: shown only to the person enrolling, never logged, stored
  by us, put in a URL or cached.
- The API remains the boundary. The pages guide the person; they grant nothing.
- No service-role key, and no new dependency (Supabase supplies the QR image).
- Code errors say only that the code did not work.

## DECISIONS (owner agreed to all, 2026-12-19)
1. **Forced or offered:** officers are sent to set it up right after signing in (proposed), rather
   than only being reminded. **Agreed.**
2. **First enrolment risk:** until an officer has enrolled, anyone who knows their password could
   enrol their own authenticator and obtain the role. Proposed: a Super Admin grants the role only
   after the person has enrolled and confirmed it (by phone or in person); for the first Super
   Admins, enrol the same day the account is created. **Agreed.**
3. **Backup authenticator:** recommended to officers, not required. **Agreed.**
4. **Lost phone:** two officers confirm the person's identity, a Supabase dashboard member removes
   the factor, the officer enrols again. Proposed: also revoke the role first and grant it again
   after re-enrolment, so the event is in our audit log. **Agreed.**
5. **Members:** may turn it on if they wish, never required. **Agreed.**

## UNCERTAINTY
- TOTP multi-factor is turned on in the project (owner confirmed 2026-12-19).
- That Supabase refuses to add a further authenticator from a session that has not passed the
  existing one. Claude verifies this against the current documentation and UAT before relying on it.
- Supabase offers no recovery codes, hence the lost-phone procedure.

## DEFERRED
Passkeys and SMS codes; "remember this device"; alerts when an authenticator is added or removed
(needs the email provider); inactivity time-outs.

## TESTS
Unit tests for every action with Supabase mocked (enrol, verify, wrong code, remove, last factor,
redirects); browser tests for signed-out redirects and caching; a manual check with a real
authenticator app against the Supabase project (works locally, needs no email).

## ACCEPTANCE CRITERIA
- [x] An officer can enrol, and afterwards `/me` reports `mfa_verified: true`.
- [x] Signing in again asks for the code before any protected page; a wrong code is refused.
- [x] Without the second step, officer permissions stay refused by the API.
- [ ] A backup authenticator can be added and removed; an officer cannot remove the last one.
- [x] No secret, code or token in logs, URLs, browser storage or the client bundle.
- [x] Lint, type checks, tests and both CI workflows pass; security review has no critical or high
      findings; the runbook covers enrolment and recovery.
