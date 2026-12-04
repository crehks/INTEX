# SR&C site: runbook
 
Step-by-step instructions for common operations tasks on the live site. For how the system works, see `docs/README.md`. For day-to-day staff tasks (publishing, review, CRM export), see the SR&C Admin Guide.
 
Never paste secret values (database passwords, `SESSION_SECRET`, API keys) into chat, tickets, documents or git.
 
## Where everything is
 
| Thing | Where |
|---|---|
| Live site | https://intex.4-02.is404.net (staff: `/admin`, field app: `/field`) |
| AWS region | Asia Pacific (Sydney), `ap-southeast-2` |
| App servers | Elastic Beanstalk environment for the site: Node.js on Amazon Linux 2023, 1 to 2 `t3.micro` instances behind an HTTPS load balancer |
| Database | Amazon RDS PostgreSQL, `db.t4g.small`, private subnets, automated backups kept 7 days |
| Database login for the app | Secrets Manager secret `srcwebsite/prod/db-credentials` (JSON with `username` and `password`), passed to the app as `DB_CREDENTIALS` |
| Saved Beanstalk configuration | Beanstalk saved configuration `src-website` |
| Logs | Beanstalk **Logs**, and CloudWatch Logs (streaming is on) |
 
## 1. Check that the site is healthy
 
1. Open https://intex.4-02.is404.net/health. `{"status":"ok"}` means the app is running.
2. Open https://intex.4-02.is404.net/health/deep. `{"status":"ok"}` means the app can also read the database. `{"status":"error"}` (HTTP 503) means the app is up but the database isn't reachable; see section 2 for the cause.
3. In the Beanstalk console, open the environment. **Health** should be **Ok** (green). The **Health** tab shows each instance.
| Symptom | Likely cause | What to do |
|---|---|---|
| Site doesn't load at all, Beanstalk health is Severe | App crashed on start, often a missing environment property | Read the logs (section 2). The app prints `[config] Missing required environment variable(s): ...` naming what is missing. Fix it (section 4). |
| `/health` ok, `/health/deep` error | Database down, restarting, or credentials wrong | Check RDS status is **Available**. If it is, check the logs for `[health/deep] database check failed`. If the database password was changed, see section 7. |
| Health went bad right after a deploy | A problem in the new version | Roll back (section 3, "Roll back"). |
 
## 2. Read the logs
 
- **Quick:** Beanstalk console → the environment → **Logs** → **Request logs** → **Last 100 lines** → **Download**. App output is in the `web.stdout.log` part.
- **Search over time:** CloudWatch console → **Log groups** → the group ending in `/var/log/web.stdout.log` for this environment.
The app never logs passwords or secret values, and the public health pages never say why something failed; the reason is only in these logs.
 
## 3. Deploy a new version
 
1. Merge the change into `main` on GitHub, then pull it on your computer.
2. In the repo folder, build the zip from what is committed (this leaves out `.env`, `node_modules` and other untracked files):
```
git archive --format=zip -o SRandC-app.zip HEAD
```
   `package.json` must be at the top of the zip, not inside a folder. Don't use GitHub's "Download ZIP" (it nests everything in a folder).
3. Beanstalk console → the environment → **Upload and deploy** → choose `SRandC-app.zip` → give a version label that says what changed (for example `2026-12-04-inquiry-delete`) → **Deploy**.
4. Wait until health is **Ok** again (a few minutes). With one instance the site can be unavailable for a minute or two, so deploy outside SR&C working hours when possible.
5. Check `/health`, `/health/deep`, the home page, and sign in at `/admin`.
6. If a file the field app caches changed (field pages, `field.css`, `field-*.js`), make sure `VERSION` in `public/field/sw.js` was bumped before building, or phones keep the old copy.
 
**Roll back:** Beanstalk console → **Applications** → the application → **Application versions** → tick the last version that worked → **Actions** → **Deploy**.
 
## 4. Change an environment property
 
Beanstalk console → the environment → **Configuration** → **Updates, monitoring, and logging** → **Edit** → **Environment properties** (runtime environment variables) → change the value → **Apply**. The app servers restart; allow a few minutes.
 
| Property | What it is |
|---|---|
| `NODE_ENV` | `production` on AWS. Turns on HTTPS redirects and secure cookies, and keeps the test accounts off. |
| `SESSION_SECRET` | Signs staff sign-in cookies. Changing it signs everyone out. |
| `DB_HOST`, `DB_PORT`, `DB_NAME` | The RDS endpoint, `5432`, and the database name. |
| `DB_CREDENTIALS` | Source **Secrets Manager**, value = the secret's ARN. Never a plain-text password. |
| `PUBLIC_BASE_URL` | `https://intex.4-02.is404.net` |
| `MAIL_FROM`, `MAIL_STUB`, `RESEND_API_KEY` | Email sender and switch. `MAIL_STUB=false` sends real email and needs the key. |
| `AI_STUB`, `AI_PROVIDER`, `AI_MODEL`, `LLM_API_KEY` | AI triage and draft replies. `AI_STUB=false` calls the real service and needs the key. |
| `USE_STUBS`, `S3_BUCKET`, `AWS_REGION` | Default switch for integrations, photo bucket, and `ap-southeast-2`. |
 
Do not add `DB_USER` or `DB_PASSWORD` on AWS; the app uses `DB_CREDENTIALS` there. Don't set `TEST_LOGIN_PASSWORD` on AWS.
 
After changing properties, save the configuration again so the record matches: **Actions** → **Save configuration** → name `src-website`.
 
## 5. A staff member can't sign in
 
- **Forgot password:** an admin opens **Staff accounts** → the person → **Reset password**. A temporary password is shown once; give it to them privately. They choose their own at their next sign-in.
- **Account deactivated:** an admin opens their account → **Reactivate account**.
- **No admin can sign in:** a developer must reset an admin's password directly in the database as the RDS master user. The app itself cannot change passwords in `app_user` (by design).
## 6. Restore the database from a backup
 
RDS keeps automated backups for 7 days and can restore to any point in that window. A restore always makes a **new** database instance; the current one is left untouched until you delete it.
 
1. RDS console → **Databases** → the SR&C database → **Actions** → **Restore to point in time**.
2. Choose **Custom date and time** (just before the problem) or **Latest restorable time**.
3. Settings for the new instance:
   - **DB instance identifier:** the old name plus `-restored-YYYYMMDD`.
   - **Instance class:** `db.t4g.small`.
   - **Connectivity:** the same VPC, the same **DB subnet group**, **Public access: No**, and the **database security group** (the one that only allows the app servers). Remove the default security group if it is added.
4. **Restore to point in time**, then wait until the new instance's status is **Available** (often 10 to 30 minutes).
5. Copy the new instance's **Endpoint** (Connectivity & security tab).
6. Change the `DB_HOST` environment property to the new endpoint (section 4).
7. Check `/health/deep` returns ok, then sign in at `/admin` and confirm the data looks right for the restore time.
8. Keep the old instance for a few days in case you need something from it, then delete it (take a final snapshot when asked).
The restored database has the same users and passwords it had at the restore time. If the app's database password was changed after that time, also do section 7 on the restored instance.
 
**Restore test record** (the brief asks for one restore tested before launch):
 
| Date | Who | Restored to | Result |
|---|---|---|---|
| | | | |
 
## 7. Change the app's database password
 
Do this if the password may have leaked, or as routine rotation.
 
1. Make a new strong password (for example with a password manager).
2. Connect to the database as the RDS master user, from a machine that can reach it (the same way `srca_web_login` was first created), and run:
```sql
ALTER ROLE srca_web_login PASSWORD 'the-new-password';
```
3. Secrets Manager console → `srcwebsite/prod/db-credentials` → **Retrieve secret value** → **Edit** → change only `password` → **Save**.
4. Beanstalk console → the environment → **Actions** → **Restart app server(s)**. Beanstalk only reads the secret when servers start, so this step is required. Between steps 2 and 4 the site can't reach the database, so do them back to back.
5. Check `/health/deep` returns ok.
Never use the RDS master user as the app's login.
 
## 8. Change `SESSION_SECRET`
 
If it may have leaked: make a new long random value (for example `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`), set it as described in section 4, and tell staff they will need to sign in again.
 
## 9. Check costs
 
Billing console → **Cost Explorer** → filter by service for the last month. The expected range and its assumptions are in the handoff document. Main costs: RDS, the load balancer, and the EC2 instances.