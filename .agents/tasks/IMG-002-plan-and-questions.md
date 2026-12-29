# IMG-002 plan and questions: the image library page and responsive image parts

Status: the owner answered "all recommended" (see OWNER ANSWERS); ready to build. Works together with the kit ticket
`IMG-002-responsive-image-ui.md` (Blueprint v3.6 section 33, `docs/architecture/image-management.md`).
IMG-001 (the backend module) is merged to `uat` and `main`, and the owner's real UAT storage check passed.

## ROLE
Next.js / React UI engineer (nextjs and testing skills), with the FastAPI side already built. Security
review is lighter than IMG-001 (no new backend rules) but still covers the upload route and the
private preview.

## TASK
**Goal:** the front-end half of the image module, without changing any page the public sees today.
1. An admin **Images** page where an officer uploads a picture for a purpose, sees every size it made,
   sets the focal point by clicking the picture, writes the description (or marks it decorative),
   and deletes a picture nothing uses.
2. Reusable parts that IMG-003 will place into the event, sponsor and gallery forms and onto public
   pages: a **ResponsiveImage** (picks the right size for the screen, keeps the frame's shape, crops
   around the focal point) and a **picture picker** (upload, progress, preview in each frame,
   "this photo is too small for this slot" warning).

Events, sponsors, gallery, Home and every public page keep working exactly as they do today. Moving
them over is IMG-003. (This is also what fixes the rough small event pictures you noticed.)

## WHAT EXISTS NOW
- Backend (IMG-001): `/api/v1/media/images` upload, manifest, private size stream (`no-store`),
  update (description, decorative, focal point), delete. Permissions: `content.manage` writes,
  `view.all` or `content.manage` reads. Pictures stay private; no public copies exist until IMG-003.
- Old forms use `PicturePreview` (two fixed frames) and plain `<img>` with `object-cover`.
- Server Actions limit bodies to a few MB today; a 12 MiB upload needs a different route.

## SCOPE (proposed)
1. **Images page** at `/admin/images` and a detail view `/admin/images/[id]`, in the existing admin
   style, shown in the portal menu to officers who hold `content.manage` or `view.all`.
2. **Upload route in Next.js** (a route handler, not a Server Action) that streams the file to FastAPI
   with the officer's sign-in held on the server, a retry key, and no token in the browser. The
   browser shows a progress bar and plain errors (too large, not a picture, too many uploads, busy).
3. **Focal point picker:** click or tap the picture (also arrow keys, and typed percentages for
   people who cannot point), with live previews in each frame for that purpose.
4. **ResponsiveImage component:** takes a list of sizes (address and width), a frame shape and a
   focal point; sets `srcset`, `sizes`, reserved space (no jumping), lazy loading except the one top
   image, a plain fallback when a picture is missing; no Next.js optimizer (the sizes are already
   made, so nothing is resized twice).
5. **Private preview** through the same site address, never cached by a shared cache.
6. **Tests:** component tests, route and page tests, and Playwright screenshots at 375, 768, 1440
   and 1920 pixels with network checks (the right size is chosen, only the top image loads first).
7. Docs: `PROJECT_STATE.md`, `build_instruction.md` (how to try the page), backlog notes.

## OUT OF SCOPE
Any change to event, sponsor, gallery, Home, About or board pages; publishing copies to a public
bucket; attaching a picture to a record; replacing a picture; the member avatar screen (waits for
member sign-in, MEM-006); bulk photo import (ADM-012b); Nginx changes.

## QUESTIONS FOR THE OWNER (recommended answer first)

**1. Do you want the Images page now, even though no other page uses it yet?**
Recommended: yes. It is the only way you can try the module yourself (upload, see the sizes, click
the focal point) before IMG-003 connects it to events. The alternative is parts only, tested by
automatic checks, with nothing to click until IMG-003.

**2. Who sees the Images page?**
Recommended: the Secretary and Content Manager can upload, edit and delete (`content.manage`); the
President, Vice President and other `view.all` officers can look but not change. The Tech
(Super Admin) sees it only if given a content or view-all role, as with other pages.

**3. How should a picture be cropped to a frame?**
Recommended: by the browser, around the focal point (the frame trims the edges, nothing is cut
from the stored picture). One click per picture then serves every frame: the wide Home strip keeps
the faces, and the square events list keeps them too. The alternative is a separate hand-drawn crop
for each frame, which is more work for every upload.

**4. "Too small for this slot": warn or block?**
Recommended: warn and allow (for example "this photo is 800 pixels wide; the Home picture looks
best at 1600 or more"), never enlarge it. The warning shows on upload and on the picture's page.

**5. Description (alt text).**
Recommended: optional at upload (as agreed in IMG-001); the Images page shows a "needs a
description" label until it is written or the picture is marked decorative. It is required before
publishing, which arrives in IMG-003.

**6. The upload route and its size.**
Recommended: add one Next.js route that accepts up to 12 MiB and passes it straight on. The browser
talks only to that route (never to FastAPI or Supabase). Locally this works at once. On the server,
Nginx still needs its 12 MB location and per-person rate limit before this goes live (already on
the list; no change in this task).

**7. How to show the parts working without touching real pages.**
Recommended: the Images pages are the showcase, plus automatic tests with sample pictures made by
the tests. No hidden test page is added to the site. The alternative is a development-only preview
page that is left out of the production build.

**8. Sample pictures for screenshots.**
Recommended: generated pictures (patterns with faces replaced by shapes and text), so no real
person's photo is used in the repository or in tests. Say if you want specific photos used instead.

**9. Avatar upload by members.**
Recommended: not in this task. There is no member sign-in screen yet (MEM-006 is on hold). The
backend already allows it, and the picker built here will be reused when members can sign in.

**10. Look and wording.**
Recommended: follow the existing admin pages (cards, green buttons, the same notices and plain
wording as Gallery). There is no approved prototype screen for an Images page, so tell me if you
have a layout you want, or I will mirror the Gallery admin page.

## ACCEPTANCE CRITERIA
- [ ] No public page changes at 375 / 768 / 1440 / 1920 px (existing screenshots still match).
- [ ] An officer with `content.manage` can upload a JPEG, PNG or WebP, sees progress, gets plain
      errors, sees every size, sets and saves the focal point (mouse, touch and keyboard), edits the
      description, and deletes an unused picture; a `view.all` officer can look only.
- [ ] Anyone else is sent away; another officer's private picture cannot be opened by a guessed
      address; previews are `no-store` and come only through the site's own address.
- [ ] ResponsiveImage picks the right size for the screen, keeps the frame's shape with no layout
      jump, crops around the focal point, loads lazily except the top image, never enlarges, and
      shows a clear fallback when a picture is missing.
- [ ] Description or "decorative" is always set before a picture can be marked ready to publish
      (the rule is enforced by the backend; the page shows it).
- [ ] Lint, type check, unit and browser tests, and the Docker smoke test pass; security review
      done for the upload route and the preview.

## RISKS TO WATCH
- Large bodies through Next.js (memory, timeouts): stream, do not buffer, and cap at 12 MiB.
- A focal point clicked on a rotated or cropped preview must map to the stored picture, not the screen.
- Screen readers: the picker needs a keyboard and typed alternative.
- Private previews must never be served from a shared cache.

## OWNER ANSWERS (2026-12-28: "all recommended")
1. Images page now: yes.
2. Secretary and Content Manager write; President, Vice President and other `view.all` officers read only.
3. The browser crops around one focal point per picture (no separate crop per frame).
4. A photo that is too small gets a warning and is allowed; never enlarged.
5. Description optional at upload; flagged "needs a description" until written or marked decorative; required before publishing (IMG-003).
6. One new Next.js upload route, up to 12 MiB, streamed to FastAPI; Nginx 12 MB location and rate limit still to do on the server.
7. The Images pages are the showcase plus automatic tests; no hidden test page.
8. Generated sample pictures only; no real person's photo in the repository.
9. Member avatar upload is not in this task (waits for MEM-006).
10. Mirror the existing Gallery admin page for look and wording.
