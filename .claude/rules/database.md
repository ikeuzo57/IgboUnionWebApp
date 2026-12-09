---
paths:
  - "backend/alembic/**"
  - "backend/app/models/**"
  - "database/**"
---
Every schema change uses Alembic. Never manually alter production schema. Destructive migrations require explicit human approval and rollback/data-preservation plan. Define real uniqueness, FK, nullability, and indexes. Do not log PII. Avoid speculative pgvector/schema work.
