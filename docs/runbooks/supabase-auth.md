# Runbook: Supabase Auth and roles (UAT)

Written for the project owner. Nothing here prints or needs a password, key or token in chat.

## Already set up (owner, 2026-12)

- **Signing keys.** The project publishes one asymmetric key (`ES256`). The API only accepts
  `ES256` and `RS256`, never `none` or a shared secret. Check any time:
  `https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json` should list a key with
  `"alg":"ES256"` (or `RS256`).
- **Authentication > URL Configuration.** Site URL `http://localhost:3000`; redirect URL
  `http://localhost:3000/auth/callback`. Change both to the UAT domain once it exists.
- **Authentication > Sign In / Providers.** Sign-ups off, Confirm email on, minimum password
  length 12.
- **Secure password change** (Authentication > Sign In / Providers > Email, if your plan offers
  it): require a recent sign-in before a password can be changed. Without it, any old session can
  set a new password without knowing the current one.

## Tell the API which project to trust

Set `SUPABASE_URL` (for example `https://<project-ref>.supabase.co`, no trailing path) in the
API's environment. It is not a secret. Without it every signed-in request is refused with 503.
The API contacts only that project's key list, over https, and caches it.

## Tell the web site which project to use

The Next.js container needs two values at run time (not build time, so one image serves every
environment): `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Both come from the dashboard's
Connect dialog. The publishable key is not a secret, but it is still kept out of Git and read
only on the server: the site has no Supabase code in the browser. **Never** give the web site the
secret (service-role) key. For local Compose, put both in your shell or an untracked `.env` next
to the Compose file; without them the sign-in page says sign-in is unavailable.

## Invitation and password-reset emails

The site accepts links of the form `<site>/auth/callback?token_hash=...&type=invite` (or
`recovery`). In the dashboard, **Authentication > Email Templates**, change the links:

- **Invite user:** `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite`
- **Reset password:** `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery`

The link only opens a page with an **Accept Invitation** button; the one-time token is used when
the person presses it. That keeps email security scanners, which open every link in a message,
from using the token up. Make sure **Site URL** is the address the person will use.

## First Super Admin and the second Super Admin

1. In the Supabase dashboard, **Authentication > Users > Add user > Send invitation**, using
   a Union-controlled address. They accept the email and set a password.
2. Copy their **User UID** (a UUID) from the Users list.
3. With the owner's go-ahead, from `backend/` with the API role's `DATABASE_URL` for UAT in
   `.env.uat` (format-check the file first, because `uv` echoes lines it cannot read):

   ```
   uv run --env-file .env.uat python -m app.bootstrap_roles grant --auth-user-id <uuid> --role SUPER_ADMIN --reason "first Super Admin" --confirm
   ```

   The very first grant needs no operator, because nobody holds SUPER_ADMIN yet. After that,
   every change needs `--operator <uuid of a current SUPER_ADMIN>`, who cannot be the person
   being changed, so the second Super Admin is granted with the first as operator. The President
   gets `EXECUTIVE` and `ROLE_CONFIRMER`; run the command once per role, with a Super Admin as
   operator.
4. The command prints `granted:` and writes an audit entry naming the operator and the reason
   (keep the reason short and free of personal details). Running it again prints `unchanged:`
   and writes nothing.

Every officer must enrol an authenticator before any permission works. The enrolment screens
come with AUTH-002.

## Logs

The invitation and reset link carries a one-time token in its query string. Nginx logs the
sign-in and callback routes without the query string, but **Cloudflare's own logs and any
browser extension or proxy in between may still hold the full link**. Treat the invitation email
like a password reset: ask officers to use it soon after it arrives, and send a fresh one if it
may have been seen. Keep Nginx, Cloudflare and Droplet log access to the named few.

## Supabase's rate limits see one address

Every sign-in and session refresh reaches Supabase from the server, so Supabase's per-address
limits count the whole site as one visitor. Someone hammering the site can use them up and make
real people see "too many attempts". The site limits form posts in Nginx first, but also check
the project's Auth rate-limit settings (Authentication > Rate Limits) and raise them to suit a
Union of this size.

## Manual sign-in check on UAT (after the steps above)

Automated tests never use the real project, so do this once by hand with the first Super Admin:

1. Open the invitation email, follow the link, press **Accept Invitation**, choose a password of
   at least 12 characters. You land on **Your Account**.
2. It shows your email and your role, and (for an officer) says a second sign-in step is needed.
3. **Sign Out**, then sign in again at `/login`. Try a wrong password: the message is the same
   whether or not the address exists.
4. Open `/account` in a private window: you are sent to `/login`.
5. In your browser's developer tools, **Application > Cookies**: the `sb-...-auth-token` cookies
   are marked **HttpOnly** (and **Secure** over https), and **Local Storage** holds nothing from
   this site.

## Taking a role away (change of office, or suspected compromise)

1. `uv run --env-file .env.uat python -m app.bootstrap_roles revoke --auth-user-id <uuid> --role <ROLE> --operator <super-admin-uuid> --reason "left office" --confirm`.
   It takes effect on that person's very next request.
2. If their account may be compromised, also disable the user in **Authentication > Users**
   and reset their password. **Revoke their roles first, then delete or ban the user:** a banned
   or deleted user's sign-in token keeps working until it expires (about an hour), and their role
   rows stay in our database, so the revoke is what ends their access at once.
3. At each election: revoke the outgoing officers, grant the incoming ones, and review who
   holds which role. Review the list every quarter.

## When things go wrong

- **Lost authenticator.** Not yet automated. Two Super Admins agree the person's identity, then
  one resets their factor in the dashboard (Authentication > Users). A written procedure comes
  with AUTH-002.
- **Both Super Admins unreachable.** The Supabase organization Owner runs the command with
  `--break-glass` instead of `--operator`. The audit entry is flagged `break_glass`. Treat it as
  a last resort and tell the other officers afterwards.
- **A sign-in request returns 503.** The API cannot load the project's keys or the database.
  Check `SUPABASE_URL` and `/api/v1/health/ready`.

## Checking the setup

`infrastructure/supabase/check-uat.sh` also confirms, once migration 0007 is applied, that the API
role cannot rewrite the role map or the audit log. If the API role ever has a different name
from `igbo_api`, the migration cannot remove those rights, and this check fails.

## What this does not do yet

Enter-and-approve checks (built with the dues and membership tasks), alerts when a role is
granted (needs the email provider), and an audit viewer (ADM-010) are not built. Until then the
audit log is read in the database with the migration role.
