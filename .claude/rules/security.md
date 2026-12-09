---
paths:
  - "backend/app/**"
  - "frontend/src/**"
  - "infrastructure/**"
---
Never place privileged Supabase/service credentials in frontend or Git. Never email plaintext passwords. Treat PII, dues, attendance, roles, private documents, and admin actions as sensitive. Authorization is enforced in FastAPI. Audit sensitive changes. Follow Blueprint MFA expectations for privileged roles.
