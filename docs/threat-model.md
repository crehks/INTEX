# SR&C threat model (one page)

Scope: public site, staff admin (`/admin`), field app (`/field`) on Elastic Beanstalk + RDS. Date 2026-12-03. Facts here were checked in code or on the running site (see `security-checklist.md`).

**Assets.** Staff accounts and sessions. Field entries (GPS, notes, metrics). Photos of people, including children, and the consent records tied to them. Inquiry and donor data (names, emails, messages, CRM notes). The public numbers (only approved entries count). The AI and email keys.

**Actors.** Anonymous visitor or bot. Malicious or curious staff (low role). Someone who finds or steals a field phone. Someone who finds a leaked secret. A spammer using the contact form to send us text meant to steer the AI.

## Top threats and what stops them

| Threat | Mitigation (file) | Residual / planned |
|--------|-------------------|--------------------|
| Password brute force | scrypt hashing (`src/password.js`); 10 failed sign-ins per 15 min per IP, successes not counted (`middleware/rateLimit.js`); same message and timing for unknown user and wrong password (`routes/admin.js`) | No per-account lockout. **MFA in progress** (hook in `routes/admin.js`, key in `config.js`). Limit counters are per instance memory. Behind the load balancer the limit may count the balancer's address, not the visitor's: needs one check (checklist 18). |
| CSRF | Session token on every state-changing request, app-wide (`middleware/csrf.js`); `SameSite=Lax` cookie; sign-out and export are POSTs | None known |
| XSS via CMS or form text | All views escape output; CMS saves text only; CSP `script-src 'self'`, no inline scripts, `object-src 'none'` (`app.js`) | CSP allows inline styles (helmet default); low |
| SQL injection | Named `.sql` files with bind parameters only; ids checked against whole-number/UUID/slug patterns first (`src/db/`) | DB role is least-privilege, so a bug would still be bounded (`db/app-role.sql`) |
| Photo-consent leak | Photos stored privately (S3 or local), served only through routes that re-check consent at send time; public gallery lists only approved entries with live consent; withdrawal hides them at once; staff review route needs editor (`routes/public.js`, `fieldPhoto.js`, `routes/admin.js`); consent rows never deleted | Staff with editor role can see unpublished photos by design |
| Lost phone with offline drafts | Server session lasts 8 h and authorizes everything; the phone holds only drafts and a non-authorizing owner hint (14 days); another account on the same phone cannot see or send the first user's drafts (`middleware/session.js`, `public/js/field-queue.js`) | Drafts sit in the phone's browser storage until sent; rely on phone screen lock. No remote wipe. |
| Prompt injection via inquiry text into AI triage | Staff press the button (bots cannot spend money); contact details removed and message cut to 2,000 chars before sending; model output must be valid JSON with allowed values; drafts containing links are dropped; result is only a suggestion and a draft, nothing is sent or assigned automatically; daily call cap; every call logged (`integrations/ai.js`, `routes/admin.js`) | A human must still read the draft. Model could be misled into a wrong type or tier; staff review records overrides. |
| Secret leakage | `.env` gitignored and never committed; deploy zips contain no secrets; DB password from Secrets Manager; test logins disabled in production (`config.js`); scans of repo, history and zips found nothing | Rotate any key ever pasted in chat. DB certificate not yet verified in prod (checklist 17). |
| Staff reading data they should not | Role checked on every request and re-read from the database; viewers cannot open CRM, inquiries, export or content; logged-in pages are `no-store` (`access.js`, `middleware/auth.js`) | Roles are three coarse levels |
| Abuse of the contact form (spam, mail to a victim) | Rate limit, honeypot, 10 KB body, validation; auto-reply only after a saved inquiry | Auto-reply can still be aimed at someone else's address in small volume |

## What the audit log really does

`audit_log` (append-only for the app login: insert only, no update or delete) gets a row for: approve entry, return entry, CRM export, withdraw consent. It does **not** record sign-ins or failures, publishing or unpublishing, CRM edits, replies, AI calls (those go to `ai_run`), or photo views. The `ip_hash` column exists but is never filled. There is no screen to read it yet (`ACCESS.auditLog` is defined for admins, no route uses it). Planned: audit-log viewer; add sign-in and publish events.

## Other residual items

- Sessions are in memory: a restart signs everyone out and more than one instance needs sticky sessions.
- Real RDS certificate verification still to switch on (checklist 17).
- MFA (TOTP) not live yet.
