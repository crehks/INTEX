# Security hardening checklist (Trello: [SEC])

Audited 2026-12-03 on branch `security/hardening`. `[verified]` = I ran it or read the code. `[inferred]` = reasoned from code/docs, not observed. Prod checks were read-only (GET/HEAD only; no logins, no writes).

| # | Item | Status | Evidence | Where |
|---|------|--------|----------|-------|
| 1 | Input validated server-side | Done [verified] | Every input route checks type, length and allowed values before use (table below). Bad input returns 400 with messages; oversize body 413 (10 KB forms, 232 KB sync). | `src/inquiry.js`, `src/fieldEntry.js`, `src/routes/admin.js`, `src/app.js` |
| 2 | Output escaped | Done [verified] | Every `<%- %>` in `src/views` is a fixed string, the layout `body`, or `JSON.stringify(...).replace(/</g,'\\u003c')`. Nothing user-typed is unescaped. `innerHTML` appears once (static markup + an integer) in `public/js/field-form.js`. Browser test: `<script>` payload in the contact form came back as `&lt;script&gt;`. | `src/views/**`, `public/js/field-form.js:104` |
| 3 | Queries parameterized | Done [verified] | All SQL lives in `src/db/queries/*.sql` with `$n` placeholders; JS passes values separately. No string/template-literal SQL in `src/`. Only template SQL is `scripts/db-load.js` (local tool, uses `escapeIdentifier`/`escapeLiteral`). Filters accept only whole numbers in range. | `src/db/index.js`, `src/integrations/db.js`, `scripts/db-load.js:44` |
| 4 | HTTPS enforced | Done [verified] | Prod: `http://` gives 301 to `https://`; TLS 1.1 refused; HSTS `max-age=31536000; includeSubDomains`. `/health` and `/health/deep` answer 200 with no redirect or cookie. Redirect target is built from `PUBLIC_BASE_URL` (no Host-header open redirect). | `src/middleware/https.js`, `src/app.js` |
| 5 | Security headers / CSP | Done [verified] | Prod and local send CSP (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'self'`, `form-action 'self'`), nosniff, no-referrer, COOP/CORP, no `X-Powered-By`. 0 CSP violations across 40+ page loads in a real browser. Known weak spot: helmet default `style-src ... 'unsafe-inline'` (low). | `src/app.js` |
| 6 | Cookies | Done [verified] | Prod `srca.sid`: `HttpOnly; Secure; SameSite=Lax`, 8 h. Session id regenerated at sign-in, destroyed at sign-out. `srca.fieldOwner` is readable by script on purpose (offline UI hint, authorizes nothing). | `src/middleware/session.js`, `src/routes/admin.js` |
| 7 | CSRF | Done [verified] | Every POST/PUT/PATCH/DELETE needs the session token (form field or `X-CSRF-Token`). Tested: missing token gives 403 on login, contact, admin POSTs and field sync; valid token reaches the handler. | `src/middleware/csrf.js` |
| 8 | Staff routes protected | Done [verified] | Every `/admin/*` and `/field/*` GET and POST tested anonymous and as viewer, editor, admin (local test accounts, 155 checks): anonymous gets 302 to sign-in (JSON paths 401); too-low role gets 403 on every page and POST; export and users are admin-only. Same anonymous results on prod. | `src/routes/admin.js`, `src/routes/field.js`, `src/access.js`, `src/middleware/auth.js` |
| 9 | Role/active re-checked per request | Done [verified] | `requireLogin` re-reads `app_user` on every request, so a deactivated or demoted user loses access on the next click. | `src/middleware/auth.js` |
| 10 | Field entry ownership | Done [verified] | `recorded_by` comes from the session, never the request; a UUID owned by someone else is refused (403). Reviewer cannot review own entry (DB CHECK). | `src/routes/field.js`, `src/db/queries/q09*.sql` |
| 11 | DB operations least-privilege | Done [verified] | App login is in role `srca_web`: column-level grants, `INSERT`-only on `audit_log` (no update/delete), no DDL, no write to `app_user`. | `db/app-role.sql` |
| 12 | Staff pages not cached | **Fixed** [verified] | Logged-in `/admin/*` pages sent no `Cache-Control`. Now `private, no-store` on all of them (was only review, photos, export). | `src/routes/admin.js` (new middleware after `requireLogin`) |
| 13 | Secrets not in repo | Done [verified] | `.env` and `.env.*` gitignored and never tracked; only `.env.example` (names, no values) is. Scanned tracked files and all 8 refs of git history for AWS/Google/Resend/Anthropic/GitHub/Slack key patterns, private keys and literal password/secret assignments: none. Parent INTEX docs scanned too: none. | `.gitignore`, `.env.example` |
| 14 | Secrets not in deploy zips | Done [verified] | Listed and scanned all 6 zips in `INTEX/deploy`: no `.env`, `.pem`, `.key`, `.git`, `.claude`, no key patterns. Only `.env.example` ships. Two stray copies (`zipFBjdE`, `ziJ48WYW`) are byte-identical/older zips, also clean; delete them. | `INTEX/deploy/` |
| 15 | Dependencies | Done [verified] | `npm audit --omit=dev`: 0 vulnerabilities. | `package.json` |
| 16 | Test accounts off in prod | Done [verified] | Prod sign-in page lists no test accounts; code ignores `TEST_LOGIN_PASSWORD` when `NODE_ENV=production`. | `src/config.js`, `src/testAccounts.js` |
| 17 | DB connection TLS verified in prod | **Open** [inferred] | Code verifies the RDS certificate only when `DB_SSL_CA_PATH` is set; otherwise it encrypts but trusts any certificate. No shipped zip contained the CA bundle, so prod is probably on the fallback. I added the public bundle to `db/global-bundle.pem` so it ships. **Action:** set `DB_SSL=true` and `DB_SSL_CA_PATH=db/global-bundle.pem` in Elastic Beanstalk, redeploy, check `/health/deep`. | `src/integrations/db.js`, `db/global-bundle.pem`, `DEPLOY_TODO.md` |
| 18 | Client IP behind ALB + nginx | **Open, needs one check** [inferred] | `trust proxy = 1`. If nginx appends the ALB address to `X-Forwarded-For`, `req.ip` is the ALB, not the visitor, so the rate limits (5 inquiries and 10 failed sign-ins per window) would be shared by everyone. Not changed: a wrong hop count would let clients fake their IP. **Check:** on the instance, compare `X-Forwarded-For` in nginx `access.log` with what the app sees; if it is `client, alb`, set hops to 2. | `src/app.js:30`, `src/middleware/rateLimit.js` |

## Routes that take input

| Route | Who | Validation (server) |
|-------|-----|---------------------|
| `POST /contact` | public | CSRF; rate limit 5/10 min; honeypot; type/country/focus/support ids checked against DB lists; lengths; email shape; consent box; source path same-site only |
| `POST /admin/login` | public | CSRF; 10 failed/15 min; length caps; same failure message and time for unknown user and wrong password; `?next=` same-site paths only |
| `POST /admin/logout` | staff | CSRF |
| `POST /admin/review/:id/approve, /reject` | editor+ | UUID id; note 5-500 chars; own-entry blocked by DB |
| `POST /admin/inquiries/:id/{status,owner,note,reply,close,ai,ai-review}` | editor+ | integer id; ids checked against DB lists; note 1-2000; reply subject 1-200, body 5-4000 |
| `POST /admin/export` | admin | CSRF; audited; CSV cells guarded against `=+-@` formulas |
| `POST /admin/updates`, `/:id`, `/:id/publish`, `/:id/unpublish` (CMS) | editor+ | type allow-list; slug pattern and uniqueness; title 200, body 6000; text only, shown escaped |
| `POST /admin/photos/:id/withdraw` | editor+ | UUID; note 5-300 |
| `POST /field/api/sync` | any staff | JSON limit 232 KB; every field re-validated (ids against DB, GPS, dates, metric allow-list and ranges, consent per person, guardian for minors); photo must pass JPEG check and is re-encoded |
| `GET /admin/inquiries?type=&status=&owner=&pillar=`, `/updates/:slug`, `/field-photos/:id.jpg` | mixed | whole-number or slug or UUID patterns; anything else 404 before the DB |

## What was run (before and after the change)

- `smoke.js` (HTTP, 155 checks: headers, anonymous, 3 roles x every admin/field GET and POST, CSRF, XSS echo, traversal): 155/155 before and after.
- Real browser (Chromium, 49 checks, all roles, public/admin/field pages, offline queue): 49/49 before and after; no CSP violations.
- `npm run budget`: 59,178 B before and after (limit 1,000,000).
- Field offline (`docs/field-offline-test.md` A steps 1-7): service worker active, 14 files cached, none from `/admin` or `/field/api`; `/field` opens offline; 10 entries saved to IndexedDB, survive close/reopen and a reconnect.

## Not run (and why)

- Real database accounts (e.g. a seeded viewer) and offline test A steps 8-10 and E (actual sync into the database, `srca.fieldOwner` cookie): need the local seed password; test accounts cannot sync by design. The change touches only `/admin` response headers, not `/field`, so risk is low, but run them before merge.
- A real inquiry submit (would write to the DB): checked CSRF-accepted validation path, honeypot and oversize instead.
- Prod sign-in, POSTs and rate-limit behavior: out of scope (read-only).
