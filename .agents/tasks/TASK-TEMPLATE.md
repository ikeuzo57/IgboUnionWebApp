\# Task `<ID>`{=html} ---
```{=html}
<Title>
```
## ROLE

\<Which skill/engineering role should own this task?\>

## TASK

**User story:**\
As a `<role>`{=html}, I want `<capability>`{=html}, so that
`<outcome>`{=html}.

**Goal:**\
\<One concise outcome.\>

## CONTEXT

**Blueprint reference:**
```{=html}
<section>
```
**ADR reference:** `<ADR IDs>`{=html}\
**UI reference:** `<prototype/page or N/A>`{=html}\
**Dependencies:** `<tickets/services>`{=html}

## CONSTRAINTS

-   `<business/security/architecture limits>`{=html}
-   Do not modify unrelated modules.
-   Preserve approved UI where applicable.

## UNCERTAINTY

-   Known decisions: \<...\>
-   Open decisions: \<...\>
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
