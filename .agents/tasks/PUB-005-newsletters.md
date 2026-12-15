# Task PUB-005 --- Newsletters archive

Status: DEFERRED to v2 (nice to have; owner decision). Not scheduled. Header, footer and stats entries for newsletters are hidden until it is picked up.

## ROLE

Full-stack implementation agent (database, fastapi, nextjs and testing skills).

## TASK

**User story:** As a visitor, I want to find past newsletters by year or keyword and read or download them.

**Goal:** the public archive at `/newsletters`.

## CONTEXT

-   Blueprint v3.5: `newsletters` (id, title, issue_date, file_id, status), `GET /newsletters`; "Published newsletter PDFs; draft files remain private."
-   Prototype: slides 14, 31 and 32 (year tabs, search, cover thumbnail, title, date, page count, summary, View and Download).
-   Dependencies: media assets table (PUB-004) and Supabase Storage for the PDFs.

## SCOPE

-   Table `newsletters` in `app` (id, title, issue_date, summary, page_count, cover and PDF media asset ids, status). Reuses `media_assets` from PUB-004, so PUB-004 goes first.
-   API: `GET /api/v1/newsletters?year=&q=&limit=&offset=` (published only, newest first) and the list of years that have issues.
-   Page: year tabs (generated from the data), search, rows as in the prototype. View and Download stay inactive until Storage exists; they link to controlled file URLs after that.
-   Local sample issues with placeholder covers. The footer subscribe form is a separate item (needs an email provider).

## UNCERTAINTY

-   PDF hosting needs Supabase Storage (FND-004). Until then rows show without working View/Download, and the page says so only in the code, not to visitors, because the sample data is local only.
-   Scheduled publication (Blueprint) is deferred to the admin task.

## ACCEPTANCE CRITERIA

-   [ ] Drafts never returned; year and search filters work; search text is never run as markup.
-   [ ] Empty, loading and error states; migration reversible; tests and Playwright baselines.
