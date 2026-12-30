# MEM-008 plan and questions: the member portal dashboard

Status: the owner answered "all recommended" (see OWNER ANSWERS); ready to build. The Executive Dashboard (the approved prototype's second
dashboard) is the task after this one; its open points are listed at the end so you can think about them.
Source of truth: the approved prototype, proposal v13 slides 18 and 35 ("Signed-in Member Dashboard"),
Blueprint, ADR-013 (roles).

## ROLE
Full-stack engineer (nextjs, fastapi, testing skills) with a mandatory security review (personal data,
authorization: a member may see only their own record).

## TASK
**Goal:** an approved member signs in and lands on their own dashboard, exactly as the prototype shows it,
filled with their real data.

What the prototype shows (left to right, top to bottom):
- Header: menu button, logo, a bell with a count, the member's photo, name and "Member".
- Sidebar: Dashboard, My Profile, Dues & Payments, Attendance, Events, Newsletters, Gallery, Documents,
  Member Directory, Settings, Support, Logout.
- "Welcome back, <first name>!" and "Member since <date>".
- Four cards: **Dues Status** (Current, "Paid up for 2026"), **Attendance** (92%, "11 of 12 meetings"),
  **Upcoming Events** (3, "See what's next"), **Membership ID** (IU-2023-0457, "Active Member").
- **Latest Announcement** (title, text, date, place, Read More, a picture with carousel dots) and
  **Upcoming Events** (three events, View all).
- **My Dues Payment History** (year, amount, status, date paid, View all), **My Attendance Overview** (a
  ring: Present 11 (92%), Absent 1 (8%), View all) and **Quick Links** (Update Profile, Make Dues Payment,
  View Attendance, Browse Documents, Visit Gallery).
- A phone layout of the same.

## WHAT EXISTS NOW
- Sign-in and roles; a member holds role MEMBER (no second factor needed, as before). `GET /api/v1/me`.
- `members` (member number like IU-2026-0001, status, joined date, `auth_user_id`), dues (registration,
  Superfund, yearly dues with carry-forward, payments) and attendance (yearly count out of 10), all behind
  officer permissions; nothing member-facing yet.
- Public events and gallery pages, event pictures from the image library.
- **Nothing sets `members.auth_user_id` yet.** The invitation that links a sign-in to a member (MEM-006,
  Brevo email) is on hold, so no real member can sign in today.
- Not built at all: notifications (the bell), announcements, documents, newsletters (deferred), member
  directory, member-editable profile, online dues payment, support.

## SCOPE (proposed)
- FastAPI: member-only endpoints under `/api/v1/me/` that find the member from the signed-in account (never
  from an id in the address): the dashboard summary, the member's own dues and payment history, the
  member's own attendance. Authorization in FastAPI; `private, no-store`; audit not needed for reads.
- Next.js: the member layout (header, sidebar) and the dashboard page at `/member`, plus the two "View all"
  pages (My dues, My attendance) as read-only, and a sign-in redirect that sends a member there.
- A local-only helper to link a test sign-in to an existing member, so the page can be tried by hand
  without invitations (never run on UAT or production without your go-ahead).
- Tests (API authorization, page, redirect), a "how to try it" section, backlog notes.

## OUT OF SCOPE
Invitations (MEM-006), the profile edit screen, notifications, documents, newsletters, member directory,
online payments, support, avatar upload, the Executive Dashboard, bulk imports, the server setup.

## QUESTIONS FOR THE OWNER (recommended answer first)

**1. How much of the portal in this task?**
Recommended: the dashboard plus read-only **Dues & Payments** and **Attendance** pages (the dashboard's
"View all" links go there), the existing public **Events** and **Gallery** pages, and **Settings** pointing
at the existing account page (sign-in and authenticator). Sidebar items that do not exist yet (My Profile,
Newsletters, Documents, Member Directory, Support) are left out of the menu until they are built. The
alternative is the dashboard alone, or showing every item with a "coming soon" page.

**2. Where do people land after signing in?**
Recommended: members go to `/member`; officers to `/admin` as today; someone who is both gets the officer
portal with a visible "Member Portal" link (and the member portal shows an "Admin Portal" link), because
roles add up. The alternative is always asking which to open.

**3. Testing without invitations.**
Recommended: a small local-only command (like the role-grant helper) that links an existing test sign-in to
a member record, refused outside local use unless you give the break-glass flag, and never run on UAT or
production without your go-ahead. The alternative is waiting for MEM-006, which is on hold.

**4. What does the Dues Status card say?**
Recommended: "Current" with "Paid up for <year>" when the member owes nothing; otherwise "Balance due" with
the amount (registration, Superfund and dues together, as the Treasurer sees it); credit paid ahead shown
apart, as the Treasurer's page already does. The history list shows each payment (date, amount, what it
paid) and the yearly balances.

**5. What does the Attendance card say?**
The prototype shows 92% and "11 of 12 meetings". The Union counts attendance as meetings attended out of
**10 a year**. Recommended: "<n> of 10 meetings" with the percentage and the ring showing Present, Excused
and Absent for this year, plus the list of meetings. The alternative is a percentage of the meetings held
so far.

**6. The "Latest Announcement" block.**
There is no announcements feature. Recommended: show the soonest upcoming event with its picture there, and
call it "Next Event" so nothing pretends to be an announcement; announcements can come later. The
alternative is leaving the block out until announcements exist.

**7. The bell and the profile photo.**
Recommended: leave the bell out (there is nothing to notify yet) and show the member's initials in a green
circle instead of a photo (profile pictures come with the avatar work, after member sign-in exists). The
alternative is showing the bell with no count.

**8. "Make Dues Payment" and "Update Profile" quick links.**
Dues are recorded by the Treasurer; there is no online payment. Profile editing is not built. Recommended:
replace "Make Dues Payment" with "How to pay your dues" (short wording you give me; until then "Contact the
Treasurer"), leave out "Update Profile", and keep View Attendance, Browse Documents (hidden until documents
exist) and Visit Gallery. The alternative is greyed-out buttons.

**9. What may a member see about themselves?**
Recommended: their own number, join date, status, dues, payments and attendance only; nothing about other
members, and no officer notes or correction reasons (attendance corrections show as the final status only).
Every answer comes from FastAPI using the signed-in account.

**10. Look and wording.**
Recommended: follow the prototype's layout, colours and card order exactly (phone layout included), with
the green sidebar of the admin portal reused where it already matches. Tell me if you want anything changed.

## NEXT: the Executive Dashboard (a separate task, for you to think about)
The prototype shows: Total Members (324, "18 this month"), Dues Collected ($12,450, "78% of annual goal"),
Attendance Rate (85%), Events Held (15), Sponsors & Ads (18 active), Membership Growth (line, Jan to Jul),
Dues Collection Overview (ring: collected, pending, total goal), Top Performing Events (a dollar amount per
event), Recent Activities, Gallery Highlights, Upcoming Events, a date range and a bell. Most of it comes from
data we already have. Two things have no data yet: **an annual dues goal** (who sets it, and where) and
**"top performing events" with dollar amounts** (we record no money per event). I will ask about these
when we draft that task.

## OWNER ANSWERS (all recommended)
1. The dashboard plus read-only Dues & Payments and Attendance pages, the existing public Events and Gallery pages, and Settings pointing at the existing account page. Sidebar items not built yet (My Profile, Newsletters, Documents, Member Directory, Support) are left out of the menu.
2. Members land on `/member`; officers on `/admin`; someone who is both gets the officer portal with a "Member Portal" link, and the member portal shows an "Admin Portal" link.
3. Testing without invitations: a local-only helper that links a test sign-in to a member record (refused outside local use without the break-glass flag; never on UAT or production without the owner's go-ahead). Reason: the Brevo account exists but the Union has no domain yet, so invitation emails cannot be sent (MEM-006 stays on hold).
4. Dues Status card: "Current - Paid up for <year>" when nothing is owed, otherwise "Balance due" with the amount (registration, Superfund and dues together); credit paid ahead shown apart; the history lists each payment and the yearly balances.
5. Attendance card: "<n> of 10 meetings" with the percentage; the ring shows Present, Excused and Absent for this year; plus the list of meetings.
6. "Latest Announcement" block: shows the soonest upcoming event with its picture, called "Next Event" (no announcements feature yet).
7. No bell; the member's initials in a green circle instead of a photo.
8. Quick links: "How to pay your dues" replaces "Make Dues Payment" (wording from the owner; until then "Contact the Treasurer"); "Update Profile" left out; View Attendance, Visit Gallery kept; Browse Documents hidden until documents exist.
9. A member sees only their own number, join date, status, dues, payments and attendance; nothing about other members; no officer notes or correction reasons (corrections show as the final status only). Every answer comes from FastAPI using the signed-in account.
10. Follow the prototype's layout, colours and card order exactly (phone layout included), reusing the admin portal's green sidebar where it already matches.
