# Local build instructions

Commands are for **PowerShell** on Windows, run from the project root
(`C:\Development\IgboUnionWebApp2`).

## Prerequisites

- Docker Desktop, running
- Node 24
- Python 3.14
- uv 0.13.14 or later

Install uv (once):

```powershell
winget install --id astral-sh.uv -e
```

Then close and reopen VS Code. To fix only the current terminal:

```powershell
$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')
uv --version
```

## Get the latest code

```powershell
git switch uat
git pull
```

## Run the whole stack in Docker

Build and start:

```powershell
docker compose -f infrastructure/docker/compose.local.yml up --build --wait
```

| URL | Served by |
|---|---|
| http://localhost:8080/ | Next.js |
| http://localhost:8080/health | Next.js |
| http://localhost:8080/api/v1/health | FastAPI |
| http://localhost:8080/api/v1/docs | FastAPI API docs |

Status, logs and stop:

```powershell
docker compose -f infrastructure/docker/compose.local.yml ps
docker compose -f infrastructure/docker/compose.local.yml logs -f   # Ctrl+C to exit
docker compose -f infrastructure/docker/compose.local.yml down
```

After changing code, run the `up --build --wait` command again.

Smoke test (Git Bash, with the stack running):

```bash
sh infrastructure/docker/smoke-test.sh
```

## Local workflow with live reload and sign-in

Three things run: the database (Docker), the API (port 8000) and the web app (port 3000).
Use port 3000 for sign-in, not the Docker stack on 8080: Supabase's Site URL points at 3000.

### One-time setup

Add to `backend/.env` (create it from `.env.example` only if you have none, because copying
overwrites it):

```
APP_ENV=local
DATABASE_URL=postgresql+psycopg://igbo:igbo_local_only@localhost:5432/igbo
SUPABASE_URL=https://<project-ref>.supabase.co
```

Create `frontend/.env.local`:

```
SUPABASE_URL=https://<project-ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=<publishable key>
API_INTERNAL_URL=http://localhost:8000
```

Both files are ignored by Git. The publishable key and project address are not secrets, but the
Supabase **secret** (service-role) key must never go in either file.

### Every time

1. Start Docker Desktop and wait for **Engine running**.
2. Start only the database (project root):

   ```powershell
   docker compose -f infrastructure/docker/compose.local.yml up -d db
   ```

3. Terminal 1, the API (http://localhost:8000/api/v1/docs):

   ```powershell
   cd backend
   uv sync
   uv run --env-file .env alembic upgrade head
   uv run --env-file .env uvicorn app.main:app --reload
   ```

4. Terminal 2, the web app (http://localhost:3000):

   ```powershell
   cd frontend
   npm ci
   npm run dev
   ```

`--reload` and `npm run dev` pick up code changes, but not `.env` changes: restart them after
editing an env file.

Sample events and albums (optional, from `backend/`):

```powershell
uv run --env-file .env python -m app.seed
```

### Sign in locally

1. In the Supabase dashboard: **Authentication > Users > Add user > Create new user**, with a
   password and auto-confirm. (Invitation emails wait for custom SMTP; see `docs/BACKLOG.md`.)
2. Copy the user's UID and give them a role in your local database (from `backend/`):

   ```powershell
   uv run --env-file .env python -m app.bootstrap_roles grant --auth-user-id <uid> --role SUPER_ADMIN --reason "local test" --confirm
   ```

   If a Super Admin already exists locally, add `--break-glass`. Use `revoke` in place of
   `grant` to remove a role.
3. Sign in at http://localhost:3000/login. An officer is taken to set up the second step: scan
   the QR code with an authenticator app on your phone and enter the code. At the next sign-in
   you are asked for a code after your password. The account page shows your email, role and
   authenticators.

### Try the membership applications screen

1. Apply database changes: `uv run --env-file .env alembic upgrade head` (from `backend/`).
2. Send a test application at http://localhost:3000/join with an email address that is not your
   own. Nobody can decide their own application. The form asks for marital status, a birthday
   (month and day only) and an "I am 18 or older" tick-box. Migration 0012 (applied with step 1)
   drops the old date-of-birth column on your local database: the years are lost on purpose, and it
   cannot be undone. Never run it on UAT or production without saying so first.
3. Give your user an officer role as above with `--role TREASURER --break-glass` (local testing
   only). Roles add up, so you keep the ones you have.
4. Open http://localhost:3000/admin, or follow **Open the Admin Portal** on the account page.

### Try Events Management

1. Give your user `--role SECRETARY --break-glass` as above (local testing only).
2. Open http://localhost:3000/admin/events and choose **Add Event**. It is saved as a draft.
3. Open the draft and choose **Publish Event**, then look for it at http://localhost:3000/events.

### Try Featured Businesses & Sponsors

1. Apply database changes: `uv run --env-file .env alembic upgrade head` (from `backend/`).
2. Load the sample sponsors if you want some: `uv run --env-file .env python -m app.seed`.
3. With the Secretary role, open http://localhost:3000/admin/sponsors, add a business, then
   choose **Publish Sponsor**. It shows on the Home page; with none published, the section is
   left out.
4. Sponsor logos need the storage setup below plus a second public bucket named `sponsor-logos`.
   Then the sponsor form has a **Logo** field with a preview, and the Home page shows the logo
   instead of the letter circle. Apply migration 0010 first (step 1).

### Try Contact Messages

1. Apply database changes: `uv run --env-file .env alembic upgrade head` (from `backend/`). This
   adds the `messages.manage` permission and gives it to the Secretary role.
2. Send a message from http://localhost:3000/contact.
3. With the Secretary role (and the second step done), open http://localhost:3000/admin/messages.
   The side menu shows how many messages are new. Open one: it becomes Read. Try **Archive**,
   **Mark as new** and **Reply by email** (it opens your own mail program).
4. The President and Vice President (Executive role) see it too. The Treasurer and Content Manager do not.

### Try Dues

1. Apply database changes: `uv run --env-file .env alembic upgrade head` (from `backend/`), or in the
   Docker stack `docker compose -f infrastructure/docker/compose.local.yml exec api alembic upgrade head`.
2. You need two officer accounts with the `TREASURER` role (the Treasurer and the Financial
   Secretary), because a payment has to be approved by someone other than the person who entered it.
   Grant the role locally with `--role TREASURER --break-glass` to two test users.
3. As the first officer, open an application and approve it: the form asks for the $50 registration
   (tick, date, how paid) and optionally some Superfund and dues. The member then shows under
   **Dues** with the Superfund and dues balances.
4. Under **Dues**, open the member, choose **Record a payment** (Superfund and/or dues). It shows as
   waiting. Sign in as the second officer, open **Payments waiting for a second officer** and
   approve it: the balances change. Try **Reverse this payment** (needs a reason and the second
   officer again) and **Add Dues for the Year** each January.
5. The President and Vice President can read everything and approve only as a flagged backup.

### Try Attendance

1. Apply database changes: `uv run --env-file .env alembic upgrade head` (from `backend/`), or in the
   Docker stack `docker compose -f infrastructure/docker/compose.local.yml exec api alembic upgrade head`.
   This adds the meetings and attendance tables (0015).
2. Give a test user the `SECRETARY` role locally (`--role SECRETARY --break-glass`). The President
   and Vice President (`EXECUTIVE`) can read only; the Treasurer cannot see Attendance.
3. Open http://localhost:3000/admin/attendance, press **Add a Meeting** (a past date lets you take the
   register straight away) and open it. Choose Present, Excused or Absent for members and press
   **Save Register**; members left without a choice can be marked later.
4. Open a marked member and use **Correct**: it needs a reason and the old status is kept.
5. **Attendance by member** shows each member's count as attended out of 10 with their excused and
   absent counts, and can be narrowed to members who attended fewer than a number.

### Try User Roles

1. Apply database changes: `uv run --env-file .env alembic upgrade head` (from `backend/`), or in the
   Docker stack `docker compose -f infrastructure/docker/compose.local.yml exec api alembic upgrade head`.
   This adds the role change requests table (0017).
2. You need three test accounts that are also members who can sign in (a member linked to a
   sign-in): one with `SUPER_ADMIN` (asks), one with `EXECUTIVE` and `ROLE_CONFIRMER` (the
   President, confirms) and a plain member to receive an office. Grant roles locally with
   `--break-glass`, never on UAT or production.
3. As the Super Admin open http://localhost:3000/admin/roles, press **Ask for a Change**, choose
   **Give an office**, an office, the member and a reason, and send it. Nothing changes yet.
4. Sign in as the President: the request is under **Waiting for confirmation**. **Confirm** it (the
   office applies on the person's next click) or **Reject** it with a note. The Super Admin who asked
   can **Take Back** a waiting request but cannot confirm it.
5. Try **Hand an office over** (one confirmation moves the office from one person to another) and
   **Take an office away**. A change that would leave fewer than two people who can confirm is
   refused. **History of changes** lists everything decided; requests not decided in 7 days lapse.

### Try the image module (IMG-001, no page uses it yet)

1. Apply database changes: `uv run --env-file .env alembic upgrade head` (from `backend/`), or in the
   Docker stack rebuild it and run `alembic upgrade head` in the `api` container. This adds the
   image module's columns and tables (0018). Existing event, sponsor and gallery pictures are untouched.
2. There is no page yet (IMG-002 adds them), so the module is checked by its tests:
   `uv run pytest tests/test_media.py` (from `backend/`, with `TEST_DATABASE_URL` set).
   To look at the result yourself, run one of your own photos through it (nothing is uploaded):
   `uv run python scripts/try_photo.py "C:/path/to/photo.jpg" gallery` (purposes: hero, event,
   gallery, board, avatar, sponsor). It writes the master and each size into a new folder next to
   the photo and reports whether the location and camera details are gone. Use a phone photo with
   location on, and one taken sideways, and open the results.
   Once you have created a private bucket named `media-staging` in the UAT Supabase project, check
   the real storage path once: `uv run --env-file .env.uat python scripts/check_storage.py` (from
   `backend/`, with `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in that file). It uploads a tiny file,
   reads it back, deletes it and prints PASSED or FAILED; it prints no key.
3. To see what a server of the planned size does, run the benchmark in a container limited to
   1 CPU and 2 GB: `docker build -t igbo-media-bench backend`, then
   `docker run --rm --cpus=1 --memory=2g --memory-swap=2g -v "<repo>/backend/app:/srv/app:ro"
   -v "<repo>/backend/scripts:/srv/scripts:ro" igbo-media-bench python scripts/benchmark_media.py`.
   It makes its own test photos.
4. Pictures nobody uses can be listed with `uv run --env-file .env python -m app.media_cleanup`
   (a dry run: it only lists ids). It removes nothing without `--confirm`; use it only with the
   owner's go-ahead.
5. Settings (optional): `MEDIA_PROCESSING_SLOTS` (photos worked on at once, default 1) and
   `MEDIA_MAX_UPLOAD_BYTES` (default and most 12 MiB). Uploads need a private Storage bucket named
   `media-staging` in the Supabase project.

### Try the Images page (IMG-002)

Nothing public changes: events, sponsors, gallery and Home still use their own pictures. The Images
page is the only place that uses the image module until IMG-003.

1. Run the API with storage settings. `backend/.env` needs `SUPABASE_URL` and `SUPABASE_SECRET_KEY`
   (the UAT project's secret key; never put it in `frontend/`), and the private `media-staging`
   bucket must exist in that project. Pictures uploaded while testing stay in that bucket; delete them
   from the Images page when you are done. Apply migrations (`uv run --env-file .env alembic upgrade head`).
2. Start the API and the web app as in "Every time" above, and sign in as an officer who holds
   `content.manage` (Secretary or Content Manager). Open **Images** in the side menu.
3. **Add a picture:** choose a use, choose a photo, press Upload Picture. A bar shows progress. You land on
   the picture's page. Try a phone photo with location on, one taken sideways, a very small photo (a
   "small for its use" note appears), a GIF and a file over 12 MB (plain messages, nothing stored).
4. **Focal point:** click or drag on the picture, use the arrow keys on the round marker (Shift moves
   further), or type the two percentages. The frames below show how each place on the site would trim it.
   Press Save Changes, reopen the page and check the point was kept.
5. **Description:** write one, or tick "only decorates"; Save Changes. The list marks pictures that still
   need a description.
6. **Delete:** only a picture no page uses can be deleted. Delete the test pictures.
7. Sign in as an officer with only `view.all` (President or Vice President): the list and pages open, but
   there is no upload, save or delete.
8. Open a picture's size address while signed out (`/admin/images/file/<id>/<size id>`): you are sent
   to sign in; nothing is shown.

### Try event pictures from the image library (IMG-003)

Events now use a picture from the Images library. Sponsors and the gallery still use their own
pictures until IMG-003b and IMG-003c. Older events keep their old picture until you choose a new one.

1. **Make the public bucket** (once, in the UAT project): Storage > New bucket, named `media-public`,
   **Public bucket** on. The private `media-staging` bucket from the Images page must exist too. Pictures
   you publish while testing are copied into `media-public`; cancelling the event removes them.
2. Apply the migration: `uv run --env-file .env alembic upgrade head` from `backend/` (0019 adds one
   column to events; downgrading forgets which picture each event used). `MEDIA_BASE_URL` in
   `frontend/.env.local` is the same public base address as for event pictures (see below).
3. Sign in as a Secretary or Content Manager and open an event (or add a draft: pictures are added
   after the draft is saved). Under **Picture**: upload a new picture (it is used at once), or press
   **Use this picture** on one already in the library. The two frames show how it will be trimmed.
4. Set the focal point and a description on the picture's page. Without a description the event page
   says so, and **Publish Event** is refused until it has one (or the picture is marked decorative).
5. Publish the event and open Home, Events and the event's page. The picture should look sharp in each
   frame: the browser takes the size that suits the frame (check in the browser's Network tab: the
   small frames load a small file, not the 1280 one).
6. Choose a different picture on the published event: the new copies appear and the old ones go.
   **Cancel** the event or **Remove picture**: the picture disappears from the public site, and the
   copies are removed from `media-public`. The private sizes stay in the library.
7. The library's Delete button refuses a picture an event uses (the page says it is in use), and
   works once it is removed.
8. Sign in as a President or Vice President (view-all): the picture shows, with no buttons.

### Try sponsor logos from the image library (IMG-003b)

Sponsors now use a logo from the Images library, the way events use a picture. Gallery photos still use their
own uploader until IMG-003c. Older sponsor logos keep showing until you choose a new one.

1. Needs the same buckets as event pictures: private `media-staging` and **public** `media-public`, and
   `MEDIA_BASE_URL` in `frontend/.env.local`. Apply the migration (`uv run --env-file .env alembic upgrade
   head` from `backend/`): 0020 adds one column to sponsors; downgrading forgets which logo each sponsor used.
2. Sign in as a Secretary or Content Manager, open **Advertising & Sponsors**, and open a sponsor (add a
   sponsor first if needed: its logo is added after the first save). Under **Logo**: upload a new logo (it is
   used at once) or press **Use this logo** on one already in the library. A transparent PNG is best; an SVG
   is refused. The card shows the logo whole, never cropped.
3. Press **Publish Sponsor**. Home should show the logo sharp inside its card (in the browser's Network tab the
   small card loads a small file). No description is needed: the page says "<name> logo".
4. **Hide Sponsor** removes the public copies from `media-public` (the private sizes stay in the library).
   Publishing it again copies them back. **Remove logo** or choosing another logo does the same for the old one.
5. The Images page refuses to delete a logo a sponsor uses, and allows it once it is removed.
6. A President or Vice President (view-all) sees the logo with no buttons.

### Try gallery photos from the image library (IMG-003c)

Albums now hold photos from the Images library, as events and sponsors do. Photos already in albums keep
working untouched, and an album may mix old and new photos.

1. Needs the buckets from the earlier image steps (private `media-staging`, **public** `media-public`) and
   `MEDIA_BASE_URL` in `frontend/.env.local`. **No migration.** The old one-photo upload is gone.
2. Sign in as a Secretary or Content Manager, open **Gallery Management** and an album (or add one). Under
   **Upload photos** choose several photos (up to 12 MB each) and press Upload: each is checked, saved in the
   library as a gallery photo and added to the album, one after another with progress. Try a photo that fails
   (a GIF) and see it stay in the list. Under **Use photos from the library** add one already uploaded. A
   photo may be in several albums.
3. Leave a photo's description empty: the public page describes it by the album's title ("Photo from ...").
   The photo rows show a preview from the library; **Save Photo**, **Move** and **Remove** work as before.
4. Press **Publish Album**. The page shows "Publishing: 3 of 7 photos ready..." and goes on until done; only
   then does the album appear on the public Gallery. Close the page halfway and press it again: it carries on.
5. Open the Gallery and the album: the grid loads small sizes, the viewer opens the photo whole from a size
   that suits the screen (check the browser's Network tab). Photos are cached for one day.
6. **Unpublish Album** hides the album at once and then removes the public copies a few photos at a time. A
   photo that another published album also holds keeps its copies. Removing a photo or deleting a draft
   album returns library photos to the library (clean-up removes them after 30 days if nothing uses them);
   older photos are deleted as before.
7. A President or Vice President (view-all) sees the album with no buttons.

### Try the member portal (MEM-008)

A signed-in member gets their own dashboard at `/member`, with read-only **Dues & Payments** and
**Attendance** pages. Invitations (MEM-006) are on hold until the Union has an email domain, so you link a
test sign-in to a member by hand. The link command runs only against a database on this machine (it refuses
anything else, with no override). No migration.

1. In the Supabase dashboard: **Authentication > Users > Add user > Create new user**, with a password and
   auto-confirm. Copy its User UID. (This is a member, not an officer: do not give it an office.)
2. You need a member record in your local database. `uv run --env-file .env python -m app.seed` makes sample
   events and albums; members come from approving an application at `/admin/applications` (approve one as an
   officer, taking the $50 registration), then open **Members** to read its number (such as `IU-2026-0001`).
3. Link the account to that member (from `backend/`; it needs `APP_ENV=local` and a database on `localhost`,
   `127.0.0.1` or the Compose `db` host, and refuses a former member):

   ```powershell
   uv run --env-file .env python -m app.link_member --member-no IU-2026-0001 --auth-user-id <uid> --reason "local test" --confirm
   ```

   It prints `linked: ...`, gives the account the MEMBER role and writes an audit entry. Undo it with
   `--unlink` (same command). Linking the same pair again prints `unchanged`.
4. Sign out of any officer session, then sign in at `/login` as the test user. You land on `/member`.
   Check: the welcome line and "Member since", the four cards (dues, attendance out of 10, upcoming events,
   membership ID), **Next Event** with its picture, the dues history, the attendance ring and the quick links.
5. Record a payment for that member as the Treasurer and approve it as a second officer; add a meeting with
   the Secretary and mark the member present, absent or excused. Reload `/member`: the cards, the ring and the
   two detail pages follow. A payment waiting for approval shows "Awaiting approval"; a reversed one shows
   "Reversed"; correction reasons and officers' notes never appear.
6. Resize to a phone width: the menu becomes a row you can scroll sideways, and the cards stack.
7. Try `/member` signed out (you are sent to sign in) and as an officer who is not a member (you are told the
   account is not linked). An officer who is also a member sees an **Admin Portal** link, and the account page
   offers **Open the Member Portal**.

### Try the Executive Dashboard (ADM-013)

Every officer (anyone who holds an office and has entered their authenticator code) now lands on the
dashboard at `/admin/dashboard` after signing in, and it is the first item in the Admin Portal menu. It
shows totals only. No migration.

1. Sign in as any officer (a Treasurer, Secretary, Content Manager, an Executive or the Tech account). You
   land on **Executive Dashboard**. A member with no office lands on `/member` instead; someone who holds no
   permission sees "You do not have access".
2. Check the five cards (Total Members and "n joined this month", Dues Collected and its percentage,
   Attendance Rate, Events Held, Sponsors & Ads), the **Membership Growth** line, the **Dues Collection
   Overview** ring (Collected, Pending, Total Goal), **Best Attended Meetings**, **Recent Activities**,
   **Gallery Highlights** (the covers of the newest published albums) and **Upcoming Events**.
3. Change the **Date range**: This year (the default), Last 30 days, Last year, or From and To dates and
   Apply. Dues Collected, Attendance, Events Held, the growth line, the ring, the bar list and the activity
   list follow it; Total Members and Sponsors do not (they are as of today).
4. Make it move: approve an application (a payment and a new member appear), record and approve a dues
   payment, take a register at a past meeting, publish an event or an album. Reload.
5. Look for what must not be there: no member's balance or amount owed, no payment history, no full names or
   emails. A payment line says only "Dues payment received from Ada O. ($50.00)".
6. A very old or backwards range (to before from, before the year 2000, over ten years) is refused and this
   year is shown. At phone width the cards and charts stack.

### Try Members

1. Apply database changes: `uv run --env-file .env alembic upgrade head` (from `backend/`). This
   adds the members table and gives every application you already approved a member record.
2. Approve an application as the Treasurer (see "Try the membership applications screen"). The
   person becomes a member, numbered like `IU-2026-0001`.
3. Open http://localhost:3000/admin/members as the Treasurer, Secretary, President or Vice
   President. Search by name, email or number; open a member; as the Treasurer set or correct the
   marital status and try **Mark inactive** (each needs a reason). The Secretary can only read.
4. The Home page "Active Members" figure now counts active members.

### Try the Audit Log

1. No database change this time; just restart the API and `npm run dev`.
2. Sign in as Tech (`SUPER_ADMIN`) with the second step done, or as a President who also holds
   `ROLE_CONFIRMER`, and open http://localhost:3000/admin/audit.
3. Do something in another page (publish a sponsor, open a message), come back and press **Filter**:
   the entry is at the top. Try the filters, and click an officer id or a record id to filter by it.
4. Nobody else (Secretary, Treasurer, Vice President) sees the section.

### Set up event pictures

Needed once. Pictures you upload while testing are stored in your Supabase project.

1. In the Supabase dashboard: **Storage > New bucket**, named `event-images`, with **Public
   bucket** on.
2. Add the project's secret key (**Project Settings > API Keys**) to `backend/.env` as
   `SUPABASE_SECRET_KEY=...`. It gives full access to the project: never put it in the frontend,
   in Git or in a message.
3. Add to `frontend/.env.local`, with your project's address:
   `MEDIA_BASE_URL=https://<project-ref>.supabase.co/storage/v1/object/public`
4. Restart the API and `npm run dev`.

The all-in-Docker stack does not read those two files. For it, set `SUPABASE_SECRET_KEY` and
`MEDIA_BASE_URL` in your shell or in an untracked `.env` next to the Compose file.

To start the second step again for a test user, remove their factor in the Supabase dashboard
(**Authentication > Users**, open the user).

### Try Gallery Management

1. Apply database changes: `uv run --env-file .env alembic upgrade head` (from `backend/`), or in the
   Docker stack `docker compose -f infrastructure/docker/compose.local.yml exec api alembic upgrade head`.
   This adds migration 0016 (a small copy of each photo, for the grid).
2. Photos need a second public bucket: in the Supabase dashboard **Storage > New bucket**, named
   `gallery-photos`, with **Public bucket** on. The secret key and `MEDIA_BASE_URL` are the ones from
   "Set up event pictures". Without them, uploads answer "cannot be stored right now".
3. Sign in as the Secretary or Content Manager and open http://localhost:3000/admin/gallery.
   **Add Album**, then choose several photos, describe each one and press **Upload**. Move them up or
   down (the first is the cover), then **Publish Album** and check http://localhost:3000/gallery.
4. The President and Vice President can open the pages but cannot change anything.
5. After more than about ten photos the page waits a few seconds between uploads: the web server
   allows about twenty form posts a minute.

## Tests and checks

From the project root:

```powershell
cd frontend
npm run lint; npm run typecheck; npm test; npm run build
cd ..
```

```powershell
cd backend
uv run ruff check .; uv run ruff format --check .; uv run pytest
cd ..
```

## Troubleshooting

- **`uv` not recognized:** reload PATH as shown under Prerequisites.
- **MSYS2 (UCRT64) terminal:** it does not use the Windows PATH. Use PowerShell.
- **Port 8080 in use:** stop the other program, or change the port in
  `infrastructure/docker/compose.local.yml`.
- **Unhealthy container:** check the logs command above.
- **`Connection refused ... port 5432`:** Docker Desktop or the database container is not
  running. Start both (steps 1 and 2 above).
- **"We could not load your account right now":** the API is not running on port 8000, or
  `SUPABASE_URL` is missing from `backend/.env` (restart the API after adding it).
- **"Sign-in is not available right now":** the Supabase values are missing from
  `frontend/.env.local` (restart `npm run dev` after adding them).

## Server deployment

Not available yet. UAT and production deployment come with the later
infrastructure task.
