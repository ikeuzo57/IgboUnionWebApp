# Igbo Union Digital Platform --- AI Development Playbook

**Purpose:** Turn the approved Igbo Union of Saint Louis blueprint into
a controlled, agent-assisted delivery process that is fast,
maintainable, secure, and inexpensive.

**Source of truth:**
`docs/blueprint/Igbo-Union-Complete-Blueprint-v3.5-Nextjs-DigitalOcean.docx`
and the approved proposal/prototype. The approved UI prototype is
immutable unless the Principal Engineer explicitly approves a design
change.

## 1. Operating Model

Use **one primary implementation agent** plus reusable skills. Invoke
reviewer, security, and test agents only at quality gates. Do not create
a permanent swarm of agents.

Human responsibilities: - Principal Engineer owns architecture, scope,
business-rule decisions, production approvals, and final merges. - Union
sponsor/product owner approves policy, content, UAT, and material scope
changes.

Agent responsibilities: - Primary Development Agent implements one small
vertical slice at a time. - Reviewer Agent inspects diffs for
correctness and architecture. - Security Reviewer runs only for auth,
authorization, PII, finance, roles, uploads, and deployment-sensitive
changes. - Test Agent expands regression coverage and verifies
acceptance criteria.

## 2. Approved Technical Baseline

  Layer            Approved direction
  ---------------- -----------------------------------------------------
  Web              Next.js + React + TypeScript + Tailwind CSS
  Authentication   Supabase Auth
  API              Python 3.14 + FastAPI
  Validation       Pydantic v2
  ORM              SQLAlchemy 2.x
  Migrations       Alembic
  Database         Supabase PostgreSQL
  Files            Supabase Storage
  Future AI        pgvector + provider-neutral Python RAG/LLM services
  Hosting          One DigitalOcean Basic Droplet (U.S.): Nginx +
                   separate Next.js and FastAPI containers
  Edge             Cloudflare DNS + CDN + TLS only
  CI/CD            GitHub Actions; images published to GHCR
  Packaging        Docker + Docker Compose
  Email            Transactional email provider such as Brevo

### Architecture rule

Core business operations follow:

`Next.js -> FastAPI -> Supabase PostgreSQL`

Next.js may use Supabase Auth for authentication, but must not directly
manipulate sensitive business tables. FastAPI owns business
authorization, validation, auditing, and transactional rules.

## 3. Repository Layout

``` text
IgboUnionWebApp/
├── CLAUDE.md
├── AGENTS.md
├── PROJECT_STATE.md
├── AI-DEVELOPMENT-PLAYBOOK.md
├── CLAUDE-CODE-COST-CONTROL.md
├── CLAUDE-CODE-QUICK-START.md
├── README-DIGITALOCEAN-MIGRATION.md
├── README.md
├── .gitignore
├── .claude/            (agents/, hooks/, rules/, skills/, settings.json)
├── .agents/            (skills/, tasks/)
├── frontend/           (src/, public/, tests/, Dockerfile, next.config.ts,
│                        package.json, .env.example)
├── backend/            (app/, alembic/, tests/, Dockerfile, pyproject.toml,
│                        .env.example)
├── database/
├── infrastructure/
│   ├── nginx/default.conf
│   ├── docker/         (compose.local.yml, compose.uat.yml, compose.prod.yml)
│   ├── digitalocean/   (setup-server.sh, deploy.sh, rollback.sh)
│   └── cloudflare/README.md
├── docs/
│   ├── blueprint/
│   ├── ui-reference/
│   ├── architecture/
│   ├── adr/
│   ├── api/
│   └── runbooks/
└── .github/
    ├── PULL_REQUEST_TEMPLATE.md
    └── workflows/      (frontend-ci.yml, backend-ci.yml,
                         deploy-uat.yml, deploy-production.yml)
```

## 4. Development Principles

1.  **Blueprint first.** Never invent a business rule that changes
    behavior.
2.  **Approved UI means approved UI.** Prototype screens are acceptance
    references, not inspiration.
3.  **Vertical slices.** Build database + API + Next.js + tests together
    for one capability.
4.  **Modular monolith.** Start with one FastAPI application organized
    by business module. Do not introduce microservices, Kubernetes,
    Kafka, Redis, service mesh, or a separate API gateway without
    measured need.
5.  **Contract first.** FastAPI OpenAPI is the API contract.
    Generate/derive Next.js client types from it where practical.
6.  **Migration discipline.** Every schema change uses Alembic. No
    manual production schema edits.
7.  **Security server-side.** Next.js guards improve UX; FastAPI
    authorization provides security.
8.  **CI is the judge.** Agents do not self-certify completion.
9.  **Human production approval.** Agents may prepare deployment; a
    human approves production.
10. **Future AI stays future.** Keep pgvector-ready design, but do not
    pay for embeddings/LLM/RAG runtime until the core product is stable.

## 5. Branch and Pull Request Strategy

Short-lived feature branches, promoted through two long-lived branches:

-   `main` --- production-ready; deploys to the production domain
    (manual approval required)
-   `uat` --- deploys automatically to `staging.<domain>` (UAT)
-   `feature/<ticket>-<short-name>`
-   `fix/<ticket>-<short-name>`

Flow: feature/fix branch -> PR into `uat` -> CI passes -> auto-deploy to
`staging.<domain>` -> UAT sign-off -> PR `uat` -> `main` -> manual
production approval. No direct pushes to `uat` or `main`.

Every PR must include: - linked task/user story; - blueprint
reference; - screenshots for UI work; - API/schema changes; - tests; -
migration notes; - security impact; - rollback note when
deployment-sensitive.

Protected `main` and `uat`: - no direct push; - CI required; - review
required. Production deployment requires manual approval.

## 6. Definition of Ready

A task is ready only when it has: - user story; - acceptance criteria; -
affected role(s); - blueprint reference; - approved UI reference when
visual; - API/data expectations; - security classification; - known
dependencies; - unresolved business questions either answered or
explicitly blocked.

## 7. Definition of Done

A task is done only when: - acceptance criteria pass; - implementation
follows the approved architecture; - unit/integration tests pass; -
relevant Playwright tests pass; - visual comparison passes for approved
UI screens; - migration is present when schema changed; - authorization
is enforced server-side; - audit logging exists for sensitive changes; -
no secrets are committed; - documentation/API contract is updated; - CI
passes; - reviewer has no blocking findings.

## 8. Agent Workflow Per Task

1.  Read `AGENTS.md`.
2.  Read `PROJECT_STATE.md`.
3.  Read only the relevant Blueprint/ADR/skill/task sections.
4.  Inspect existing implementation before editing.
5.  Produce a short implementation plan.
6.  Implement the smallest complete vertical slice.
7.  Add/update tests.
8.  Run local validation.
9.  Run reviewer agent.
10. Run security reviewer if the change is security-sensitive.
11. Fix blocking findings.
12. Open PR with evidence.
13. Merge only after CI and human review.
14. Update `PROJECT_STATE.md`.

## 9. Delivery Plan

### Phase 1 --- Foundation (Weeks 1--2)

Deliver: - repository structure; - Next.js / React shell; - FastAPI
application; - `/health` endpoint; - Supabase UAT project; -
SQLAlchemy/Alembic baseline; - Docker images (Next.js + FastAPI), Nginx and Compose; - DigitalOcean UAT
deployment; - Cloudflare DNS/CDN/TLS setup; - GitHub Actions; -
logging/error handling; - secrets management; - initial ADRs.

**Proof slice:** Public Events. Build `GET /api/v1/events`,
`GET /api/v1/events/{id}`, Next.js events list/detail, database tables,
tests, and deploy end-to-end.

Exit gate: browser -\> Next.js -\> FastAPI -\> Supabase works in UAT.

### Phase 2 --- Public Website (Weeks 3--5)

Implement in this order: 1. Home 2. About Us 3. Programs & Events 4.
Gallery 5. Newsletters 6. Membership information 7. Contact 8.
Sponsors/advertising display 9. Moderated Igbo news feed

For every approved prototype page, add Playwright screenshot regression
so agents cannot silently redesign the interface.

### Phase 3 --- Membership & Authentication (Weeks 6--7)

Implement: 1. public membership application; 2. `PENDING` application
state; 3. Admin review queue; 4. approve/reject/request-info; 5.
duplicate checks; 6. Supabase identity/invitation provisioning; 7.
member record and member number; 8. role assignment; 9. activation; 10.
login/password reset; 11. audit events.

Critical rule: **Join Us is not direct account creation.** Approval
precedes Supabase activation. Never email plaintext passwords.

### Phase 4 --- Member Portal (Weeks 8--9)

Build vertical slices: 1. Member Dashboard 2. Member Profile 3. Dues
history/status 4. Attendance 5. Upcoming events 6. Newsletters 7.
Gallery/documents 8. Member directory 9. Privacy/settings

### Phase 5 --- Executive & Admin (Weeks 10--12)

Executive: - KPIs; - membership growth; - dues collection; - attendance
trends; - events; - sponsor visibility; - reports.

Admin: - membership applications; - member management; - Supabase
provisioning controls; - dues entry/import; - attendance; -
events/content/newsletters/gallery; - advertising; - news moderation; -
roles/permissions; - audit logs; - system settings.

Use explicit permissions rather than broad "admin means everything"
checks.

### Phase 6 --- Integration (Week 13)

-   approved news sources;
-   sponsor/business content;
-   transactional email;
-   final cross-module UX;
-   background work only if actual workload requires it.

### Phase 7 --- QA & UAT (Weeks 14--16)

Run: - functional regression; - authorization matrix; - object-level
access tests; - responsive/browser tests; - visual regression; - import
validation; - backup/restore rehearsal; - accessibility checks; - UAT
with Union representatives.

Fix acceptance defects; treat new scope as change control.

### Phase 8 --- Launch (Weeks 17--18)

-   production Supabase;
-   production DigitalOcean;
-   Cloudflare DNS/TLS;
-   production secrets;
-   migration;
-   smoke tests;
-   monitoring;
-   admin orientation;
-   handover/runbook;
-   30-day warranty begins.

## 10. Recommended CI Pipeline

### Frontend

-   install locked dependencies;
-   lint;
-   unit tests;
-   production build;
-   Playwright critical-path tests;
-   visual regression on UI-sensitive PRs.

### Backend

-   dependency install;
-   Ruff/lint;
-   type checking where configured;
-   pytest;
-   migration validation;
-   OpenAPI generation/diff;
-   Docker build.

### Security

-   secret scan;
-   dependency vulnerability scan;
-   no service-role keys in frontend bundle;
-   authorization tests for protected endpoints.

### Deployment

-   merge to `uat` -\> deploy UAT (`staging.<domain>`);
-   UAT smoke test;
-   PR `uat` -\> `main`, then manual approval -\> production;
-   production health check;
-   rollback if health check fails.

## 11. Test Pyramid

Unit: - service/domain rules; - Next.js components/state.

Integration: - FastAPI + PostgreSQL; - repository/service/API
behavior; - authorization.

E2E critical journeys: - visitor submits membership application; - Admin
reviews/approves; - member activates account/logs in; - member views
profile/dues/attendance; - Admin records dues; - Admin records
attendance; - Executive views dashboard; - Admin publishes event; -
visitor views event.

Do not generate large volumes of low-value tests.

## 12. Security Gates

Security review is mandatory when a PR touches: - Supabase Auth/JWT; -
roles/permissions; - membership approval/provisioning; - member PII; -
dues/finance; - file upload/download; - bulk import; - audit logs; -
secrets; - deployment; - future AI retrieval.

Privileged roles should use MFA according to the Blueprint. Service
credentials remain server-side. Sensitive mutations are auditable.

## 13. Cost-Control Rules

-   One FastAPI modular monolith.
-   One small DigitalOcean Basic Droplet initially.
-   Managed Supabase instead of self-hosting PostgreSQL.
-   Cloudflare free/low-cost capabilities first.
-   No Kubernetes.
-   No microservices.
-   No Redis until measured caching/queue need.
-   No Kafka.
-   No paid observability suite until free/basic monitoring is
    insufficient.
-   No production RAG/LLM until core launch succeeds.
-   Prefer open-source libraries with active maintenance.
-   Require justification before adding dependencies.
-   Use `LOCAL`, `UAT`, `PRODUCTION` only.
-   Feature-flag incomplete optional capabilities.

## 14. Architecture Decision Records

Create and approve these before broad implementation: - ADR-001 Modular
Monolith - ADR-002 Supabase Authentication - ADR-003 FastAPI
Authorization - ADR-004 DigitalOcean Hosting - ADR-005 Cloudflare
Edge - ADR-006 Approved UI Prototype Is Source of Truth -
ADR-007 Audit Logging - ADR-008 File/Media Storage - ADR-009
Role/Permission Model - ADR-010 OpenAPI Contract Strategy -
ADR-011 Next.js and Container Hosting - ADR-012 Python Runtime

## 15. Initial Backlog

### Epic FND --- Foundation

-   FND-001 Repository/bootstrap
-   FND-002 Next.js shell
-   FND-003 FastAPI shell
-   FND-004 Supabase UAT
-   FND-005 SQLAlchemy/Alembic
-   FND-006 Docker
-   FND-007 GitHub Actions
-   FND-008 DigitalOcean UAT
-   FND-009 Cloudflare
-   FND-010 Logging/health/error model
-   FND-011 ADR baseline

The FND-001 task file covers the bootstrap baseline of FND-002, FND-003,
FND-006 and FND-007. Alembic stays in FND-005.

### Epic PUB --- Public Site

-   PUB-001 Events proof slice
-   PUB-002 Home
-   PUB-003 About
-   PUB-004 Gallery
-   PUB-005 Newsletters
-   PUB-006 Membership information
-   PUB-007 Contact
-   PUB-008 Sponsors
-   PUB-009 News feed
-   PUB-010 Visual regression baseline

### Epic MEM --- Membership

-   MEM-001 Application schema/API
-   MEM-002 Application UI
-   MEM-003 Admin review queue
-   MEM-004 Approve application
-   MEM-005 Reject/request info
-   MEM-006 Supabase invitation
-   MEM-007 Activation/login
-   MEM-008 Audit trail

### Epic MPR --- Member Portal

-   MPR-001 Dashboard
-   MPR-002 Profile
-   MPR-003 Dues
-   MPR-004 Attendance
-   MPR-005 Events
-   MPR-006 Publications
-   MPR-007 Documents/gallery
-   MPR-008 Directory/privacy

### Epic ADM --- Executive/Admin

-   ADM-001 Executive KPIs
-   ADM-002 Membership management
-   ADM-003 Dues entry
-   ADM-004 Bulk dues import
-   ADM-005 Attendance management
-   ADM-006 Content management
-   ADM-007 Advertising
-   ADM-008 News moderation
-   ADM-009 Roles/permissions
-   ADM-010 Audit viewer
-   ADM-011 Reports

## 16. First Two Weeks --- Practical Sequence

Day 1: - repository; - Blueprint/prototype copied into docs; -
`AGENTS.md`; - skills; - ADRs; - branch protection.

Day 2: - Next.js shell; - FastAPI shell; - local configuration; -
`/health`.

Day 3: - Supabase UAT; - SQLAlchemy; - Alembic; - initial database
connectivity.

Day 4: - Docker; - GitHub Actions; - lint/test/build gates.

Day 5: - DigitalOcean UAT; - Cloudflare; - deploy frontend/API; - smoke
test.

Days 6--8: - Events database/API; - OpenAPI client contract; - Events
UI.

Days 9--10: - tests; - visual regression; - logging; - security
baseline; - architecture review; - demo the proof slice.

Do not start broad feature development until the proof slice is deployed
successfully.

## 17. Project Completion Gate

The project is ready for handover when: - approved launch scope is
deployed; - UAT is signed off; - critical E2E journeys pass; - security
review has no unresolved critical/high findings; - backup/restore has
been rehearsed; - production monitoring is active; - Union owns domain,
Cloudflare, DigitalOcean, Supabase, and source-control accounts; - admin
documentation/runbook is delivered; - source code and production
configuration guidance are handed over; - warranty/support process is
documented.

## 18. Claude Code Operating Profile

Claude-native configuration lives under `.claude/`: path-scoped rules, on-demand skills, isolated subagents, project settings, and deterministic safety hooks. `CLAUDE.md` stays deliberately short because it loads every session.

Use Haiku for cheap mechanical/research work, Sonnet for most engineering, and Opus only for difficult architecture/security/cross-cutting work. Use `/model` as the source of truth for current account availability.

See `CLAUDE-CODE-COST-CONTROL.md` and `CLAUDE-CODE-QUICK-START.md`.

## Next.js implementation and hosting
Authoritative decision: `docs/adr/011-nextjs-frontend.md` (Next.js, container hosting, CI). Non-negotiable: FastAPI is the sole business API and authorization boundary; service-role keys only in FastAPI; no tokens in localStorage; Next.js and FastAPI run as separate Docker containers behind Nginx on the DigitalOcean Droplet; Cloudflare is DNS/CDN/TLS only; never shared-cache authenticated responses.
