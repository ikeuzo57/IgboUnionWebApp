# FND-001 — Repository bootstrap
## ROLE
Full-stack implementation agent.
## TASK
Scaffold `frontend/` (Next.js App Router, standalone output) and `backend/` (FastAPI) with Dockerfiles, `infrastructure/nginx/default.conf`, `infrastructure/docker/compose.local.yml`, `.github/workflows/frontend-ci.yml` and `backend-ci.yml`, `.gitignore` and `README.md`. No business features.
## CONTEXT
Read CLAUDE.md, PROJECT_STATE.md, ADR-004, ADR-005, ADR-011 and ADR-012. Target layout is in AI-DEVELOPMENT-PLAYBOOK.md section 3.
## CONSTRAINTS
Alembic and database setup belong to FND-005. No paid provisioning, Droplet access or production changes. Out of scope: deploy workflows and `infrastructure/digitalocean/` scripts. Preserve approved UI. Use supported compatible versions, lockfiles, and `.env.example` files without secrets. Containers run as non-root. No service-role key in frontend.
## UNCERTAINTY
Report version choices before implementation.
## INPUT
Approved blueprint v3.5 (sections 10, 11, 21) and repository state.
## OUTPUT
Frontend and backend skeleton, README, tests, lint/typecheck/build, `/health` served by Next.js and `/api/v1/health` served by FastAPI, Docker images, and local startup instructions. `docker compose up` must serve Next.js at `/` and FastAPI at `/api/v1/health`, both through Nginx on localhost. CI: npm ci, lint, typecheck, Vitest, next build, Docker build, Compose smoke test. Report results and blockers.
## ACCEPTANCE CRITERIA
- [ ] Version and adapter choices were reported and approved before scaffolding.
- [ ] `docker compose up` serves `/`, `/health` and `/api/v1/health` through Nginx on localhost.
- [ ] Only Nginx publishes a port; both app containers run as non-root.
- [ ] Frontend lint, typecheck, Vitest and `next build` pass.
- [ ] Backend lint and pytest pass on Python 3.14.
- [ ] Both CI workflows pass, including Docker build and Compose smoke test.
- [ ] Lockfiles and `.env.example` files are committed; no secrets are committed.
- [ ] README documents local startup.
