# Backlog

Known follow-ups, none of which blocks feature development. Each names the task that must finish it. Move an item into a task file when that task starts, and delete it here when done.

## Before UAT is public (infrastructure task, FND-008)

- Rate-limit public `/api/v1/` endpoints, restrict `/api/v1/health/ready`, and set a database statement timeout.
- Run migrations with a separate database role; limit the API role to data access on `app`.
- Confirm `app` is not in the Supabase Data API's exposed schemas.
- Choose the Supabase connection mode and TLS settings.
- No `db` service or local default credentials in the Droplet Compose file.
- Security headers in Nginx (CSP, nosniff, referrer policy, frame ancestors).
- Monitor `/api/v1/health/ready`, not the status of `/events`: the list streams a loading screen first, so a failing API shows the error page with status 200.
- Add a secret scan, dependency scan and OpenAPI diff to CI (playbook section 10).

## Before the pages go public (owner input, pages tasks)

- Real hero and event photos (placeholders for now) and the exact footer wording.
- Phone navigation: the prototype has none, so header links are hidden below 1024 px. Design a menu for approval.
- Switch on the inactive header, footer and "Host an Event" entries as their pages are built.

## Before any write endpoint or sign-in

- `image_path` must be a validated relative storage key; pages must not use it verbatim.
- Set `Cache-Control`: short public caching for public data, `private, no-store` otherwise.
- Decide whether to add row-level security as a second layer on `app` tables.

## Tooling (low priority)

- ESLint 9 is out of support; move to 10 when the Next.js lint plugins support it.
- TypeScript is held at 6.0 until lint tooling supports 7.
- Starlette's test client prefers `httpx2` over `httpx`.
- Set branch protection on `main` and `uat`, if not already done.
