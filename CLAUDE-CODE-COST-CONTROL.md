# Claude Code Cost & Context Control

## Budget
Working MVP control ceiling: **$600** of Claude Code/API-equivalent usage. This is a management ceiling, not a target to consume.

## Routing
Use `/model` as the source of truth for models available to the account.
- **Haiku:** search, summaries, mechanical edits, boilerplate, simple/repetitive low-risk work.
- **Sonnet:** default engineering—Next.js/FastAPI features, migrations, tests, CI/CD, routine debugging/refactors.
- **Opus:** architecture, complex authorization/provisioning, difficult cross-cutting debugging, security-sensitive review, production readiness.

Before Opus, ask whether the task can be split into a smaller Sonnet task.

## Effort
Use low/medium for bounded routine work; default/high where verification matters; reserve extra-high/max for genuinely difficult work. Higher effort can increase files read, tool use, and token consumption.

## Session rules
1. One ticket per session when practical.
2. `/clear` before unrelated work.
3. `/compact` only to continue the same long task.
4. Keep root `CLAUDE.md` short.
5. Put path-specific constraints in `.claude/rules/`.
6. Put procedures in `.claude/skills/`.
7. Use `.claude/agents/` for isolated review/research.
8. Never paste the whole Blueprint into routine prompts.
9. Prefer task files and exact Blueprint references.
10. Keep completion reports concise.

## Cumulative budget checkpoints
| Stage | Target |
|---|---:|
| Foundation + proof slice | $50–$90 |
| Public site | $110–$180 |
| Membership/Auth | $180–$280 |
| Member Portal | $250–$380 |
| Executive/Admin | $330–$500 |
| QA/UAT/Launch | $400–$600 |

If a stage exceeds its range: stop, inspect rework/context causes, split oversized tasks, move routine work down-model, and clear unrelated sessions.

## Do not save money by skipping
Tests, authorization, migration review, visual regression, high-risk security review, UAT, production smoke tests, or rollback planning.
