# AI use disclosure

## 2026-11-30: prototype 1 skeleton and audit fixes

Claude Code (Anthropic) wrote these changes at Cameron Rehkow's direction, in full-draft mode, from his written specifications (PROTOTYPE_HANDOFF.md and an audit fix list).

Generated:
- The prototype 1 skeleton: Express app, config, integration stubs, query loader and Q1-Q16 query files, layouts, Home and placeholder pages, field app shell, design tokens and CSS, `npm run db:load`.
- The audit fixes: body parsing limits, signed-cookie sessions, CSRF tokens, rate limiting and honeypot, the single-statement Q11 rewrite, shallow and deep health checks, caching and compression, HTTPS redirect, nav `built` flags, favicon, Open Graph tags, field manifest icons, database TLS option, least-privilege role `db/app-role.sql`, `npm run budget`, and the notes in `docs/README.md`.

Cameron will review and test this code before it is committed or merged. Design choices marked as assumptions in HANDOFF.md still need team agreement.
