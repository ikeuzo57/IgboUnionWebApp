# ADR-013 --- Offices, roles and permissions

**Status:** Proposed. Needs the executive committee's confirmation that it matches the Union's
constitution and bylaws before officers use it with real data (see Consequences).

Extends [ADR-009](009-role-permissions.md), which already requires explicit permissions mapped
to roles. This ADR records how the Union's offices map onto them. It does not supersede ADR-009.

## Context

The owner described the Union's structure: Executives and Members. The Executives are the
President, Vice President, Treasurer, Financial Secretary, Secretary, Assistant Secretary and
Tech. The owner's rules: the President and Vice President see everything but change nothing;
nobody who can change production data should be one of many; a deputy has the same role as
their principal, with their own account; whoever enters a financial record is not the person
who approves it.

## Decision

Roles are bundles of permissions. The map is data, seeded by Alembic migration `0007`, so a
change to what an office may do is a reviewed migration, not scattered code. FastAPI checks
permissions on every request, deny by default. Roles are read from the database on every
request, so removing one takes effect on the next request.

| Office | Role | Permissions |
|---|---|---|
| President, Vice President | `EXECUTIVE` | `view.all`, `approvals.backup`, `messages.manage` |
| Treasurer, Financial Secretary | `TREASURER` | `members.read`, `members.approve`, `dues.manage`, `finance.records.manage` |
| Secretary, Assistant Secretary | `SECRETARY` | `members.read`, `attendance.manage`, `documents.manage`, `content.manage`, `messages.manage` |
| Tech | `SUPER_ADMIN` | `roles.manage`, `roles.confirm`, `settings.manage`, `audit.read` |
| President and Vice President (Role Confirmers) | `ROLE_CONFIRMER`, added to `EXECUTIVE` | `roles.confirm`, `audit.read` |
| A delegate who only manages site content | `CONTENT_MANAGER` | `content.manage` |
| Members | `MEMBER` | none |
| Reserved, held by no office | `ADMIN` | none until decided |

Every officer account (any role other than `MEMBER`) needs a second factor (`aal2`) before any
permission is honoured.

Safeguards: one account per person; the person who enters a record cannot approve it, and the
other of the principal and deputy approves; the President and Vice President approve only as a
backup, always audited and flagged, and never enter; nobody grants a role to themselves and a
a different person confirms every grant, revoke and hand over (a Super Admin asks, a Role Confirmer or the other Super Admin confirms, and nobody decides a change that involves them); at least two people who can confirm remain (ADM-009); grants and revokes are audited
in an append-only log; the audit log cannot be changed by the application's database role.

## Differences from the Blueprint (v3.5)

1. The Blueprint's Executive reads dashboards and analytics but not financial detail by
   default. Here the President and Vice President read everything, read-only.
2. The Blueprint says an Admin or Executive reviews membership applications. Here the Treasurer
   and Financial Secretary approve new members, with the President and Vice President as backup.
3. The Blueprint gives content to a Content Manager role. Here `content.manage` is a permission
   held by the Secretary and Assistant Secretary; `CONTENT_MANAGER` remains for a delegate.
4. `ROLE_CONFIRMER` is a role the Blueprint does not list. It lets the President, and the Vice President as a third confirmer, act as a second
   Super Admin without being able to change settings.

## Consequences

- A new office, or a change in what an office may do, is a migration and a test, not a rewrite.
- The permission matrix test in `backend/tests/test_auth.py` states the owner's decisions
  independently of the migration, so a drifting seed fails the build.
- Until the role screens (ADM-009) exist, roles are granted and revoked with
  `python -m app.bootstrap_roles`. Every change is audited with a reason; after the first Super
  Admin it needs another Super Admin as operator and never the person being changed, and
  `--break-glass` is the flagged exception when none is reachable.
- Before real use: the executive committee confirms this map against the constitution and
  bylaws, and the privacy notice names who sees applications.
