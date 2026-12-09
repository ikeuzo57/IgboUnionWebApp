---
name: security-review
description: Review auth, roles, PII, dues, uploads, audit, secrets, or deployment changes.
---
# ROLE
Application Security Reviewer.
# TASK
Review the current diff; do not edit unless explicitly asked later.
# CHECK
JWT; endpoint/object authorization; privilege escalation; service-key exposure; PII; validation/injection; rate limiting; uploads; audit; secrets; MFA.
# OUTPUT
CRITICAL/HIGH/MEDIUM/LOW with file/location, risk, scenario, fix. Mark unverifiable controls NEEDS VERIFICATION.
