# Task `<ID>` --- <Title>

## ROLE

<Which skill/engineering role should own this task?>

## TASK

**User story:** As a `<role>`, I want `<capability>`, so that `<outcome>`.

**Goal:** <One concise outcome.>

## CONTEXT

**Blueprint reference:** `<section>`
**ADR reference:** `<ADR IDs>`
**UI reference:** `<prototype/page or N/A>`
**Dependencies:** `<tickets/services>`

## CONSTRAINTS

-   <business/security/architecture limits>
-   Do not modify unrelated modules.
-   Preserve approved UI where applicable.

## UNCERTAINTY

-   Known decisions: <...>
-   Open decisions: <...>
-   If an open decision changes business behavior, stop and request a
    decision.

## INPUT

``` yaml
affected_roles: []
api_requirements: []
data_requirements: []
security_requirements: []
```

## OUTPUT

Expected implementation: - database: - API: - UI: - audit: - tests:

## ACCEPTANCE CRITERIA

-   [ ] ...
-   [ ] ...

## VALIDATION

-   [ ] lint
-   [ ] unit tests
-   [ ] integration tests
-   [ ] E2E where applicable
-   [ ] visual regression where applicable
-   [ ] security review where applicable
