# INTEX
This repository contains the files related to our Integrated Exercise for SCRA. The functionality lets people learn about SRCA and users from all across the world access, and for staff, manage the site for SRCA when deployed. This is a academic project for the Information Systems Junior Core at BYU.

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

**The deployed app connects as a member of the least-privilege role `srca_web`, never as `postgres` or the RDS master user.** Roles and grants: `docs/README.md` ("Database roles").

### Layout

| Path | What it is |
|---|---|
| `server.js` | Entry point (`npm start`, which is what Elastic Beanstalk runs) |
| `src/config.js` | Reads environment variables; exits with a clear message if one is missing |
| `src/app.js` | Express setup: health checks, HTTPS redirect, helmet, compression, static caching, body parsing, sessions, CSRF, views, 404 and error handling |
| `src/nav.js` | Header/footer links with a `built` flag per page |
| `src/integrations/` | `db.js` (pg pool), `mail.js` (Resend), `storage.js` (S3), `ai.js` (LLM). Mail, storage and AI are stubs while `USE_STUBS=true` |
| `src/db/queries/` | Q1-Q16 from `db/srca_queries.sql`, one file each, plus `app-focus-areas.sql`; `src/db/index.js` loads and runs them |
| `src/middleware/` | `session.js` (signed cookie), `csrf.js`, `rateLimit.js` (limits + honeypot), `https.js`, `auth.js` (`requireLogin`/`requireRole` stubs, not wired yet) |
| `src/routes/` | `public.js`, `admin.js`, `field.js` |
| `src/views/` | `layouts/` (site, field), `partials/`, `public/`, `field/` |
| `public/css/tokens.css`, `fonts.css` | Every brand value and the brand font (placeholder until the team's brand lands); the field app never loads `fonts.css` |
| `public/field/manifest.webmanifest` | Placeholder web app manifest for the field app |
| `db/` | Schema and query source files (IS 402), `app-role.sql` (least-privilege app role) |
| `scripts/` | `db-load.js`, `field-budget.js` |
| `docs/` | Health checks, database roles, caching, CSRF notes; `AI_DISCLOSURE.md`; admin guide, runbook and handoff (later) |

### Configuration

Variable names are listed in `.env.example`. Values never go in the repo: locally they live in `.env` (gitignored); on AWS they are Elastic Beanstalk environment properties, with the database password from Secrets Manager.
