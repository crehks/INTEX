# INTEX
This repository contains the files related to our Integrated Exercise for SR&C. The functionality lets people learn about SR&C and users from all across the world access, and for staff, manage the site for SRCA when deployed. This is a academic project for the Information Systems Junior Core at BYU.

## Prototype 1: skeleton

Node.js 22 + Express, server-rendered EJS views, plain CSS, `pg` with raw SQL. No front-end framework and no build step.

### Run locally

1. Start PostgreSQL 16. With Docker (port 5434 so it does not clash with other local Postgres installs):
   ```
   docker run -d --name srca-pg16 -e POSTGRES_PASSWORD=<choose one> -e POSTGRES_DB=srca -p 5434:5432 postgres:16
   ```
2. Copy `.env.example` to `.env` and fill in every value. `DB_ADMIN_USER=postgres` / `DB_ADMIN_PASSWORD` = the password from step 1 (schema owner, used only by `db:load`). `DB_USER` / `DB_PASSWORD` = the app login, e.g. `srca_web_local` and a password you choose; `db:load` creates it. Also `DB_PORT=5434`, `DB_NAME=srca`, `DB_SSL=false`, `USE_STUBS=true`.
3. `npm install`
4. `npm run db:load` loads `db/sr&c_schema.sql` (35 tables plus sample data) and `db/app-role.sql` (the app role). It drops and recreates every table, so never point it at a database with real data.
5. `npm start`, then open http://localhost:3000. Health: http://localhost:3000/health (process) and /health/deep (database).
6. `npm run budget` (with the app running) checks the field app stays under 1 MB.
7. Staff sign-in: the seed accounts (`@srca.example`) have placeholder password hashes after `db:load`. Give them a local password without writing it anywhere:
   ```powershell
   $env:DEV_SEED_PASSWORD = Read-Host "Dev password"
   npm run db:dev-passwords
   Remove-Item Env:DEV_SEED_PASSWORD
   ```
   Then sign in at http://localhost:3000/admin/login (for example `hannah.lindgren@srca.example` = admin, `marcus.bell@` = editor, `ruth.maeta@` = viewer). Re-run after every `db:load`.

**The deployed app connects as a member of the least-privilege role `srca_web`, never as `postgres` or the RDS master user.** Roles and grants: `docs/README.md` ("Database roles").

### Layout

| Path | What it is |
|---|---|
| `server.js` | Entry point (`npm start`, which is what Elastic Beanstalk runs) |
| `src/config.js` | Reads environment variables; exits with a clear message if one is missing |
| `src/app.js` | Express setup: health checks, HTTPS redirect, helmet, compression, static caching, body parsing, sessions, CSRF, views, 404 and error handling |
| `src/nav.js` | Header/footer links with a `built` flag per page |
| `src/adminNav.js` | Staff nav items with the lowest role allowed for each |
| `src/password.js` | scrypt password hashing (Node's built-in `crypto`) |
| `src/integrations/` | `db.js` (pg pool), `mail.js` (Resend), `storage.js` (S3), `ai.js` (LLM). Mail, storage and AI are stubs while `USE_STUBS=true` |
| `src/db/queries/` | Q1-Q16 (the only copy since the IS 402 query file was retired 2026-12-01), one file each, plus `app-*.sql` app queries (focus areas, sign-in, session reload, approved this month); `src/db/index.js` loads and runs them |
| `src/middleware/` | `session.js` (express-session, in-memory store), `csrf.js`, `rateLimit.js` (limits + honeypot), `https.js`, `auth.js` (`requireLogin` re-reads the user every request; `requireRole` by minimum role) |
| `src/routes/` | `public.js`, `admin.js`, `field.js` |
| `src/views/` | `layouts/` (site, admin, field), `partials/`, `public/`, `admin/`, `field/` |
| `public/css/tokens.css`, `fonts.css` | Every brand value and the brand font (placeholder until the team's brand lands); the field app never loads `fonts.css` |
| `public/field/manifest.webmanifest` | Placeholder web app manifest for the field app |
| `db/` | `sr&c_schema.sql` (IS 402 schema, sample data and built-in checks; copy of `INTEX/db/sr&c_schema.sql`), `app-role.sql` (least-privilege app role) |
| `scripts/` | `db-load.js`, `field-budget.js`, `set-dev-passwords.js` (local seed passwords from `DEV_SEED_PASSWORD`) |
| `docs/` | Health checks, database roles, caching, CSRF notes; `AI_DISCLOSURE.md`; admin guide, runbook and handoff (later) |

### Homepage project stories

The Home carousel reads only published `story` items linked to an approved field entry, with active story consent and a photo that passes the same photo-consent checks as the public field-photo route. If there are no eligible admin selections, it shows the three newest eligible stories. An admin can select and order up to three stories in **Updates and results**; editors can publish stories but cannot choose the homepage order. The carousel does not autoplay.

For a local visual preview without adding database records, open `/?previewStories=1` in development. These clearly labelled bathroom and water-tank examples are never enabled in production and are not publishable field stories.

Before deploying these features to an existing database, a database owner must run `db/migrations/2026-12-03-home-featured-stories.sql` and `db/migrations/2026-12-03-public-partners.sql`, then re-run `db/app-role.sql`. Do not run `db:load` against a live database. The story migration adds the nullable homepage position and enforces unique positions; it does not create or publish stories. The partner migration seeds the existing public list, with no unconfirmed relationship for the Church.

Admins can add, reorder, and hide partners at **Public partners** in the staff site. Hidden rows are retained for later restoration. Public entries appear as a responsive card grid on About; there is no fixed-length roster.

### Configuration

Variable names are listed in `.env.example`. Values never go in the repo: locally they live in `.env` (gitignored); on AWS they are Elastic Beanstalk environment properties, with the database password from Secrets Manager.
