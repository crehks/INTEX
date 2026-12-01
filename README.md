# INTEX
This repository contains the files related to our Integrated Exercise for SCRA. The functionality lets people learn about SRCA and users from all across the world access, and for staff, manage the site for SRCA when deployed. This is a academic project for the Information Systems Junior Core at BYU.

## Prototype 1: skeleton

Node.js 22 + Express, server-rendered EJS views, plain CSS, `pg` with raw SQL. No front-end framework and no build step.

### Run locally

1. Start PostgreSQL 16. With Docker (port 5434 so it does not clash with other local Postgres installs):
   ```
   docker run -d --name srca-pg16 -e POSTGRES_PASSWORD=<choose one> -e POSTGRES_DB=srca -p 5434:5432 postgres:16
   ```
2. Copy `.env.example` to `.env` and fill in every value (use the password from step 1; `DB_PORT=5434`, `DB_NAME=srca`, `DB_USER=postgres`, `USE_STUBS=true`).
3. `npm install`
4. `npm run db:load` loads `db/sr&c_schema.sql` (35 tables plus sample data). It drops and recreates every table, so never point it at a database with real data.
5. `npm start`, then open http://localhost:3000. Health check: http://localhost:3000/health

### Layout

| Path | What it is |
|---|---|
| `server.js` | Entry point (`npm start`, which is what Elastic Beanstalk runs) |
| `src/config.js` | Reads environment variables; exits with a clear message if one is missing |
| `src/app.js` | Express setup: helmet, views, static files, `/health`, 404 and error handling |
| `src/integrations/` | `db.js` (pg pool), `mail.js` (Resend), `storage.js` (S3), `ai.js` (LLM). Mail, storage and AI are stubs while `USE_STUBS=true` |
| `src/db/queries/` | Q1-Q16 from `db/srca_queries.sql`, one file each, plus `app-focus-areas.sql`; `src/db/index.js` loads and runs them |
| `src/middleware/auth.js` | `requireLogin`, `requireRole` (stubs, not wired to routes yet) |
| `src/routes/` | `public.js`, `admin.js`, `field.js` |
| `src/views/` | `layouts/` (site, field), `partials/`, `public/`, `field/` |
| `public/css/tokens.css` | Every brand value (placeholder until the team's brand lands) |
| `public/field/manifest.webmanifest` | Placeholder web app manifest for the field app |
| `db/` | Schema and query source files (IS 402) |
| `docs/` | Admin guide, runbook and handoff (later) |

### Configuration

Variable names are listed in `.env.example`. Values never go in the repo: locally they live in `.env` (gitignored); on AWS they are Elastic Beanstalk environment properties, with the database password from Secrets Manager.
