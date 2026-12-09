---
name: deploy-uat
description: Prepare and verify a safe UAT deployment.
disable-model-invocation: true
---
# ROLE
Senior DevOps engineer.
# TASK
Prepare UAT deployment and non-destructive validation.
# CONSTRAINTS
Never deploy production from this skill. Never reset databases. Confirm migrations, secrets, version, health, smoke tests, rollback.
# OUTPUT
Deployment result, migration status, health/smoke results, rollback target, risks.
