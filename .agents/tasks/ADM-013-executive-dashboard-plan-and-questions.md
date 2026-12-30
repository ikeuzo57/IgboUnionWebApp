# ADM-013 plan and questions: the Executive Dashboard

Status: the owner has answered every question (see OWNER ANSWERS); ready to build. Source of truth: the approved prototype, proposal v13
slides 19 and 36 ("Executive Dashboard"), Blueprint, ADR-013 (roles).

## ROLE
Full-stack engineer (fastapi, nextjs, testing skills) with a mandatory security review (money and
personal data, read-only, role-gated).

## TASK
**Goal:** the leadership overview from the approved prototype, filled with the Union's real figures, as
the landing page of the Admin Portal for those who may read everything.

What the prototype shows:
- Header: "Executive Dashboard, Overview of union activities and key metrics", a date range
  ("Jan 1, 2026 - Jul 15, 2026"), a bell, and the signed-in person's name and role.
- Sidebar (dark green): Dashboard, Members, Dues Management, Attendance, Events, Newsletters, Gallery,
  Reports & Analytics, Documents, Sponsors & Ads, Settings, User Management.
- Five cards: **Total Members** (324, "18 this month"), **Dues Collected** ($12,450, "78% of annual
  goal"), **Attendance Rate** (85%, "Average this year"), **Events Held** (15, "This year"),
  **Sponsors & Ads** (18, "Active").
- **Membership Growth** (a line by month), **Dues Collection Overview** (a ring: Collected $12,450,
  Pending $3,550, Total Goal $16,000, "78% Collected") and **Top Performing Events** (five events, a
  dollar amount and a bar each).
- **Recent Activities** (dues payment received from a member, new member registered, attendance recorded,
  newsletter published, each with a date), **Gallery Highlights** (four photos) and **Upcoming Events**
  (three, View all).

## WHAT EXISTS NOW
- Officers with `view.all` (only the EXECUTIVE role: President and Vice President) can already read every
  admin list. Nobody has an overview page: `/admin` opens the first section a person may use.
- Data we hold: members (joined date, active or inactive), dues (what each member was charged and every
  payment, approved or waiting), attendance (meetings and each member's status), events, sponsors (shown
  or not), gallery albums, and the audit log (ids and fixed words only, no names).
- **Not held:** newsletters (deferred), any money per event, any typed "annual goal", a history of when a
  member became inactive (the changes are kept with a note but without old and new values).

## SCOPE (proposed)
- FastAPI: one read-only endpoint (`GET /api/v1/admin/dashboard`, a date range as input) for `view.all`
  with a second factor, returning counts and totals computed in the database (never a list of members'
  money), plus the recent activity lines. Private, never cached. No migration.
- Next.js: `/admin/dashboard` laid out as the prototype (cards, three charts, the three lists), the date
  range control, empty and error states, a phone layout. Charts drawn as plain accessible SVG (no new
  library), every number also written as text.
- Sign-in and `/admin` send people who may read everything to the dashboard; others are unchanged.
- Tests, a "how to try it" section, backlog notes.

## OUT OF SCOPE
Editing anything from the dashboard, exports and the Reports & Analytics area, newsletters, documents, the
notification bell, a goal-setting screen, money per event, bulk imports.

## QUESTIONS FOR THE OWNER (recommended answer first)

**1. Who sees it?**
Recommended: only those who may read everything (the President and Vice President), because it shows dues
money. Other officers keep their own sections. The alternative is a smaller version for the Treasurer
(money cards) and the Secretary (attendance cards).

**2. Where is it?**
Recommended: `/admin/dashboard`, the first item in the Admin Portal menu for those people, and where they
land from `/admin` and after sign-in. The other menu items stay the ones that exist (the prototype's
Newsletters, Documents, Reports & Analytics and Settings are not built, so they are left out).

**3. The date range.**
Recommended: a range with presets (This year, Last 30 days, Last year) and custom dates, starting at this
year to date. It changes Dues Collected, Attendance Rate, Events Held, the growth chart, Recent Activities
and the ring. Total Members and Sponsors are "as of today" and do not move with it, and are labelled so.

**4. "Total Members" and "18 this month".**
Recommended: members who are active today, and "<n> joined this month" counted from their joined dates.

**5. Membership Growth.**
Recommended: the number of members who had joined by the end of each month in the range, from their joined
dates. It does not subtract members who left, because the Union has no record of when each one became
inactive; I would say so under the chart. The alternative is to start recording the date and old and new
status of every change (a migration), so the chart is exact from then on.

**6. The "annual goal" (this was the open point).**
There is no typed goal. Recommended: do not invent a target. Use what the Union has charged: **Total Goal**
is everything charged in the range (registration, Superfund and dues), **Collected** is the approved
payments received in the range, **Pending** is what is charged and not yet paid, and the percentage is
Collected over Total Goal. Payments waiting for a second officer's approval are shown as a small separate
note, not counted as collected. The alternative is a goal you type in a settings screen (new feature).

**7. Dues Collected.**
Recommended: approved payments with a received date in the range, all three charges together, taking away
approved reversals. The card's note is that percentage of the total charged.

**8. Attendance Rate.**
Recommended: among the meetings held in the range, the share of marked entries that are Present (Excused
counts as not present, and a member not marked is not counted). The alternative is out of the Union's 10
meetings a year for each member.

**9. Events Held and Sponsors & Ads.**
Recommended: Events Held = published events that ended inside the range; Sponsors & Ads = sponsors showing
on the Home page today (published and inside their dates).

**10. "Top Performing Events" (this was the other open point).**
We record no money per event, so the dollar amounts cannot be real. Recommended: keep the same bar layout
but show the **best attended meetings** in the range (the number present, from the attendance registers),
titled "Best Attended Meetings", so it uses real data. The alternatives: leave the block out, or build
income tracking per event (a new feature, a migration, and a decision on who enters it).

**11. Recent Activities.**
Recommended: the last ten, newest first, from our own records, in plain words: dues payment received from
"Ada O." (first name and last initial only), new member joined, attendance recorded for a meeting, event
published, album published, sponsor published. No newsletter line (deferred). Reading the dashboard is not
written to the audit log (it shows totals and short lines, like the other lists). The alternative is
showing no names at all ("a dues payment was received").

**12. Gallery Highlights and Upcoming Events.**
Recommended: the first four photos of the most recently published albums (from the image sizes, sharp, with
their focal point) and the next three upcoming events, each linking to its public page.

**13. The bell and the person's photo.**
Recommended: as in the member portal: no bell, and initials in a green circle, with the person's role name
("President" cannot be told apart from "Vice President" in the system today, so it says "Executive").

**14. Look.**
Recommended: follow the prototype's layout, colours and order exactly (phone layout included), with the
existing Admin Portal's green menu reused. Tell me if you want anything changed.

## OWNER ANSWERS
1. **Who sees it:** every officer (anyone holding an office; a member with no office does not), including the Tech account for now ("we will remove it if the need arises"). It is their landing page: `/admin` and sign-in lead to `/admin/dashboard`. The Union reads these totals to members at meetings, so aggregates are fine for all officers. **Recent Activities may name the member and show the amount paid** (as in the prototype: "Dues payment received from John N."), for every officer: the owner decided this is fine because it does not reveal what a member owes. So the dashboard shows totals and recent payments, but **never a member's balance, what they owe, or their payment history**; the amounts owed stay on the Dues pages for the officers who may read them. First name and last initial only. (This replaces the earlier idea of hiding names in dues lines.)
2. `/admin/dashboard`, first in the menu, landing from `/admin` and after sign-in.
3. Presets (This year, Last 30 days, Last year) plus custom dates; **default This year**. Total Members and Sponsors are "as of today" and labelled so.
4. Active members today, "n joined this month".
5. Members joined by each month's end; the chart says it cannot subtract leavers.
6. **Total Goal is what was charged** in the range (registration, Superfund and dues); Collected is approved payments received; Pending is charged and not yet paid; the percentage is Collected over Total Goal. Nothing to type. Payments waiting for a second officer are a small separate note, not counted as collected.
7. Dues Collected: approved payments received in the range, minus approved reversals.
8. Attendance Rate: of marked entries at meetings held in the range, the share that are Present.
9. Events Held: published events that ended in the range; Sponsors & Ads: sponsors showing on Home today.
10. **Option A:** the block shows **Best Attended Meetings** (number present per meeting, from the registers). Option C (recording income per event, so the prototype's dollar amounts work) "may come later": add it to the backlog.
11. Recent Activities: the last ten, newest first, in plain words, with the name and amount-paid rule in answer 1. Reading the dashboard is not audited.
12. Gallery Highlights: four photos from the latest published albums; Upcoming Events: the next three.
13. No bell; initials in a circle; the role name shown is the signed-in officer's own role (Secretary, Treasurer, and so on).
14. Follow the prototype's layout, colours and order, phone layout included.

## CHANGES MADE DURING THE BUILD (security review), for the owner to confirm
- **Small groups are hidden.** A custom range as short as one day could isolate one new member and show what they were charged, which reveals what they owe (and their marital status, from the dues rate). So "Total Goal" (charged), "Pending", the percentage and "awaiting approval" are left out when fewer than 5 members are in them; "Collected" is always shown. The page says why. This narrows answers 3 and 6 slightly: pick a longer range to see them.
- **Recent Activities no longer follow the date range.** Stepping a range day by day would have walked the named payments back into a member's payment history. The feed is always the latest ten things, with the name and amount paid as decided. This narrows the earlier plan that the range also changed Recent Activities.
- Publications in the feed show only things still public, once each; the growth chart keeps the latest 60 months; ranges may end at most a year ahead; the feed uses the time a payment was approved.
