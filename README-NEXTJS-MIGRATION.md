# Upgrade instructions
Replace the old governance kit, not application code. Back up or commit existing files first. Remove `.claude/skills/angular` and `.agents/skills/angular` from the local repository before copying this kit. Replace the old blueprint and proposal in active reference folders; archive older versions outside active agent context. Keep original approved UI prototype unchanged. Start FND-001 before PUB-001.

## Next.js implementation and hosting
Authoritative decision: `docs/adr/011-nextjs-frontend.md` (read it for Next.js, hosting and CI details). Non-negotiable: FastAPI is the sole business API and authorization boundary; service-role keys only in FastAPI; no tokens in localStorage; Workers/OpenNext hosting is proposed pending Phase 1 validation.
