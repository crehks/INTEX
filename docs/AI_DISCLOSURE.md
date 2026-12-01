# AI use disclosure

## 2026-11-30: prototype 1 skeleton and audit fixes

Claude Code (Anthropic) wrote these changes at Cameron Rehkow's direction, in full-draft mode, from his written specifications (PROTOTYPE_HANDOFF.md and an audit fix list).

Generated:
- The prototype 1 skeleton: Express app, config, integration stubs, query loader and Q1-Q16 query files, layouts, Home and placeholder pages, field app shell, design tokens and CSS, `npm run db:load`.
- The audit fixes: body parsing limits, signed-cookie sessions, CSRF tokens, rate limiting and honeypot, the single-statement Q11 rewrite, shallow and deep health checks, caching and compression, HTTPS redirect, nav `built` flags, favicon, Open Graph tags, field manifest icons, database TLS option, least-privilege role `db/app-role.sql`, `npm run budget`, and the notes in `docs/README.md`.

Cameron will review and test this code before it is committed or merged. Design choices marked as assumptions in HANDOFF.md still need team agreement.

## 2026-12-01: field entry form, sync endpoint and review queue

Claude Code (Anthropic) wrote these changes at Cameron Rehkow's direction, in full-draft mode, from his written task (online field form + review queue).

Generated: `/field/new` entry form and `/field` entry list (`src/views/field/`), `public/js/field-sync.js` and `field-form.js`, `src/fieldEntry.js` (server validation and the entry-type-to-metric mapping), the real `POST /field/api/sync` and `GET /field/api/token` (`src/routes/field.js`), `/admin/review` with approve/return (`src/routes/admin.js`, `src/views/admin/review.ejs`), new `app-*.sql` query files, Q10 extra columns, the grants in `db/app-role.sql`, the signed-in `npm run budget`, and the CSS for these pages. Cameron chose the techniques outside class code (fetch, geolocation, randomUUID, JSON responses, keeping Q9's ON CONFLICT) and the metric mapping; see `INTEX/CLASS_SCOPE.md`.

Cameron will review and test this code before it is committed or merged.

## 2026-12-01: offline field app (PWA pass)

Claude Code (Anthropic) wrote these changes at Cameron Rehkow's direction, in full-draft mode, from his written task (installable, offline-first field app, text entries only).

Generated: the service worker `public/field/sw.js` and `public/field/offline.html`; the IndexedDB queue and sync loop `public/js/field-queue.js`; `public/js/field-home.js`; changes to `public/js/field-sync.js` and `field-form.js` (save to the phone first, edit mode); the status bar partial `src/views/field/_status.ejs`; field route and view changes (no personal data in cached pages, `/field/api/my-entries`, user in `/field/api/token`); `sw.js` headers in `src/app.js`; budget script additions; CSS; `docs/field-offline-explained.md` and `docs/field-offline-test.md`. Cameron approved the browser features outside class code (service worker, Cache API, IndexedDB, online/offline events, manifest); see `INTEX/CLASS_SCOPE.md`.

Cameron will review and test this code before it is committed or merged.
