> Historical scope notes: current blueprint v3.5 governs conflicts; this file does not independently define launch scope.

# MVP-v1.md
## Igbo Union of Saint Louis Digital Platform

### Project Goal
Build a modern, responsive web application that enables the Igbo Union of Saint Louis to manage members, track dues, publish newsletters, manage events, and provide a centralized digital presence for the association.

## User Roles
- Public Visitors
- Members
- Administrators

## Public Website Navigation
- Home
- About Us
- Newsletters
- Programs & Events
- Board Members
- Member Login

## Key Features
- Admin-created member accounts
- Send expiring Supabase activation invitations after approval
- Newsletter management
- Attendance tracking
- Dues management
- Bulk Excel dues upload
- Announcements
- Reports and dashboards

## Tech Stack
- Next.js / React
- Tailwind CSS
- shadcn/ui + Radix UI
- Python 3.14 / FastAPI
- PostgreSQL
- DigitalOcean (Docker, Nginx) / Cloudflare DNS-CDN-TLS
- Supabase Auth / JWT
