# Local login guide: test accounts with no database

Use this to sign in to the staff site and the field app on your own computer **before the
database is set up** (or when your local database is not running). It takes about five
minutes.

## What you get

Three test accounts that sign in without the database. All three use the same password,
which **you** choose and keep in your own `.env` file.

| Email | Role | Where it lands after sign-in |
|---|---|---|
| `test.admin@srca.test` | Admin | Staff dashboard (sees every tool) |
| `test.editor@srca.test` | Editor | Staff dashboard (no admin-only tools) |
| `test.field@srca.test` | Field worker (viewer) | Field app |

Safety rules built into the code (`src/testAccounts.js`, `src/config.js`):

- They work **only on your computer**. When `NODE_ENV=production` (the AWS site) they are
  switched off, even if a password is set.
- The password is never in the code or in git. `.env` is in `.gitignore`.
- They are for **looking around**. They can't approve or return entries or send field
  entries, because there's no real staff row to record that against. The page says so
  when you try.

## Before you start

- Node.js 22 (`node -v` should print `v22...`).
- The repo cloned, on branch `feature/prototype-1-design`.
- A terminal open in the repo folder (the folder that has `package.json` in it).

## Step by step

### 1. Install the packages (first time only)

```powershell
npm install
```

### 2. Make your `.env` file (first time only)

Copy the example file:

```powershell
Copy-Item .env.example .env
```

### 3. Fill in `.env`

Open `.env` in your editor. The site refuses to start if any of the values below are blank,
**even when there is no database**. With no database, placeholder values are fine:

```
NODE_ENV=development
PORT=3000
SESSION_SECRET=any-long-random-text-at-least-32-characters-long
DB_HOST=localhost
DB_PORT=5434
DB_NAME=srca
DB_USER=placeholder
DB_PASSWORD=placeholder
DB_SSL=false
USE_STUBS=true
PUBLIC_BASE_URL=http://localhost:3000
MAIL_FROM=test@example.org
AWS_REGION=ap-southeast-2
```

If you already have a working `.env` (with a real local database), keep your values and
only do step 4.

### 4. Choose the test password

At the bottom of `.env`, set `TEST_LOGIN_PASSWORD`. It needs **12 or more characters**,
otherwise the test accounts stay off. For example (pick your own):

```
TEST_LOGIN_PASSWORD=reef-lagoon-canoe-482
```

Teammates can share one password over Slack, or each pick their own. It only works on the
computer whose `.env` it is in.

### 5. Start the site

```powershell
npm start
```

Leave this terminal open. You should see the server start on port 3000. With no database
you may see log lines about the database not being reachable; that's expected.

Want to see exactly what happens with no database while yours is running? Start a second
copy pointed at a port where nothing is listening, in a second terminal:

```powershell
$env:PORT = '3011'; $env:DB_PORT = '5999'; npm start
```

Then use <http://localhost:3011> instead of 3000 in the steps below. Close that terminal when
you are done: the two settings stay set in it until you do.

### 6. Open the sign-in page

Go to <http://localhost:3000/login>. (It forwards to `/admin/login`.)

Below the form you should see a dashed box: **"Test accounts are on (this computer only)"**
listing the three emails. If you don't see it, see Troubleshooting.

### 7. Sign in

Type one of the emails (capitals don't matter) and the password from step 4, then
**Sign in**.

- `test.admin@srca.test` or `test.editor@srca.test` lands on the **dashboard**.
- `test.field@srca.test` lands on the **field app**.

### 8. Sign out or switch accounts

On the staff site, use **Sign out** at the top right, then sign in with another test email.
The field app has no sign-out button yet: open <http://localhost:3000/admin> and sign out
there.

## What works with no database

| Page | With no database |
|---|---|
| Public home, Get involved | Works. The results numbers and focus-area details show "can't be loaded right now". |
| Contact | Page and office details show; the form is replaced by a "not available right now" note. |
| Staff dashboard, review queue | Layout and sidebar work; a "No data yet" note replaces the counts and the list. |
| Inquiries, Lite CRM, Updates, Photos, CRM export, Staff accounts | Open (they're placeholder pages for now). |
| Role checks | Work. For example, the editor gets "Not available for your role" on Staff accounts. |
| Field app home | Works. "Sent to the office" says it can't reach the office. |
| Field entry form | Shows a "database is not connected" note: projects and entry types come from the database. |

Nothing you do with a test account is saved anywhere.

## When the database is up

The test accounts keep working, and the pages fill in with real data. To test anything
that saves (approving entries, sending field entries, the inquiry form's staff side), sign
in with a real seed account instead (`...@srca.example`). Seed accounts need a password
set once after every `npm run db:load`:

```powershell
$env:DEV_SEED_PASSWORD = Read-Host "Dev password"
```

```powershell
npm run db:dev-passwords
```

```powershell
Remove-Item Env:DEV_SEED_PASSWORD
```

## Turning the test accounts off

Delete the `TEST_LOGIN_PASSWORD` line from `.env` (or leave it blank) and restart the site
(`Ctrl+C`, then `npm start`). Anyone still signed in with a test account is signed out on
their next click.

## Troubleshooting

| What you see | Fix |
|---|---|
| The site exits at start with "Missing required environment variable(s)" | A value from step 3 is blank. Fill it in (placeholders are fine). |
| No dashed "Test accounts are on" box | `TEST_LOGIN_PASSWORD` is missing, shorter than 12 characters, or `NODE_ENV` is `production`. Fix `.env`, then restart. |
| The server log says the password is shorter than 12 characters | Make it longer, then restart. |
| "That email and password do not match..." | Wrong password: check `.env`, and that you restarted after editing it. Note there is no "s" in `.test`: `test.admin@srca.test`. |
| "The database is not connected, so staff accounts can't sign in" | You used a real `@srca.example` email with no database. Use a test email. |
| "Too many sign-in attempts from this connection" | Ten failed tries in 15 minutes. Wait 15 minutes, or restart the server (the counter resets). |
| "Test accounts can look around but cannot approve or return entries" | Expected. Use a real seed account with the database up. |
| Changes to `.env` do nothing | `.env` is read only at start: stop the server (`Ctrl+C`) and run `npm start` again. |

## Never

- Commit `.env` or paste the test password into a file in the repo.
- Set `TEST_LOGIN_PASSWORD` on Elastic Beanstalk. It would be ignored there anyway, but it
  doesn't belong there.
