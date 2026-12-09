# Claude Code Quick Start

1. Copy this kit into the repository root.
2. Put the approved Blueprint/prototype under `docs/blueprints/` and `docs/ui-reference/`.
3. Start Claude Code from the repository root.
4. Run `/model`; use Sonnet for normal implementation.
5. Start FND-001 first; after foundation and UAT gates, start PUB-001 by invoking `/task-start` and pointing it to `.agents/tasks/PUB-001-events-proof-slice.md`.
6. Resolve business-rule blockers before implementation.
7. Implement the proof slice.
8. Invoke `/task-finish`.
9. Open a PR using `.github/PULL_REQUEST_TEMPLATE.md`.
10. Deploy UAT only after CI/review succeeds.

Suggested first prompt:
`Implement PUB-001 using the approved task file. Keep the change limited to this vertical slice. Use relevant rules/skills, run required tests, and do not redesign the approved Programs & Events UI.`

Use `/clear` before starting an unrelated ticket.

First task: `/task-start .agents/tasks/FND-001-repository-bootstrap.md`
