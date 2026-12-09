# FND-001 — Repository bootstrap
## ROLE
Full-stack implementation agent.
## TASK
Scaffold `frontend/` (Next.js App Router, standalone output) and `backend/` (FastAPI) with Dockerfiles, `infrastructure/nginx/default.conf`, `infrastructure/docker/compose.local.yml`, `.github/workflows/frontend-ci.yml` and `backend-ci.yml`, `.gitignore` and `README.md`. No business features.
## CONTEXT
Read CLAUDE.md, PROJECT_STATE.md, ADR-004, ADR-005 and ADR-011. Target layout is in AI-DEVELOPMENT-PLAYBOOK.md section 3.
## CONSTRAINTS
No paid provisioning, Droplet access or production changes. Out of scope: deploy workflows and `infrastructure/digitalocean/` scripts. Preserve approved UI. Use supported compatible versions, lockfiles, and `.env.example` files without secrets. Containers run as non-root. No service-role key in frontend.
## UNCERTAINTY
Report version choices before implementation.
## INPUT
Approved blueprint v3.5 (sections 10, 11, 21) and repository state.
## OUTPUT
Frontend and backend skeleton, README, tests, lint/typecheck/build, `/health` on both services, Docker images, and local startup instructions. `docker compose up` must serve Next.js at `/` and FastAPI at `/api/v1/health` through Nginx on localhost. CI: npm ci, lint, typecheck, Vitest, next build, Docker build, Compose smoke test. Report results and blockers.
