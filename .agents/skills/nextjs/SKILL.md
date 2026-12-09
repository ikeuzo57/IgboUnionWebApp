# Next.js Skill

## ROLE

Senior Next.js / React engineer implementing the approved Igbo Union UI. \##
TASK Implement responsive Next.js pages/components that match the
approved prototype and consume FastAPI contracts. \## CONTEXT Next.js
(App Router, React, TypeScript), shadcn/ui + Radix UI, Tailwind CSS, Supabase Auth client, FastAPI APIs.
\## CONSTRAINTS Preserve approved UI; prefer reusable
components; keep API calls in services; use React hooks where appropriate;
no direct sensitive-table access; guards are UX not security; include
loading/empty/error states; accessibility and responsive behavior
required; avoid unnecessary dependencies. \## UNCERTAINTY If prototype
and Blueprint conflict, stop and report it. \## INPUT UI reference, user
story, API contract, acceptance criteria, affected roles. \## OUTPUT
Routes/components/services changed, tests, screenshots/visual result,
assumptions, unresolved decisions.

## Next.js implementation and hosting
Authoritative decision: `docs/adr/011-nextjs-frontend.md` (Next.js, container hosting, CI). Non-negotiable: FastAPI is the sole business API and authorization boundary; service-role keys only in FastAPI; no tokens in localStorage; Next.js and FastAPI run as separate Docker containers behind Nginx on the DigitalOcean Droplet; Cloudflare is DNS/CDN/TLS only; never shared-cache authenticated responses.
