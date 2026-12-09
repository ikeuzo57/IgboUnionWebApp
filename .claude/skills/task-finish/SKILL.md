---
name: task-finish
description: Validate and close an implementation task before PR.
---
Re-read acceptance criteria. Run relevant lint/build/tests and visual checks. Confirm migrations, authorization, and audit coverage. Use reviewer/security subagent when required. Do not call the task done if validation fails. Prepare PR summary and update `PROJECT_STATE.md`.
