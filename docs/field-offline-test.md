# Field app offline acceptance test (text entries only)

Goal: **10 entries recorded in airplane mode sync after reconnecting, with nothing lost or duplicated.** Photos are not part of this test (photo gate).

## A. Desktop Chrome with DevTools (can be done on a laptop)
1. `npm start`, sign in at `http://localhost:3000/admin/login` as a viewer (for example `ruth.maeta@srca.example`), then open `http://localhost:3000/field`.
2. DevTools (F12) → **Application** → Service workers: `/field/sw.js` shows **activated and running**, scope `/field`. Cache storage shows `srca-field-<version>` with `/field`, `/field/new`, CSS, JS, icons and `offline.html`.
3. Note the starting count:
   ```sql
   SELECT count(*) FROM field_entry WHERE note LIKE 'TEST-10 #%';
   ```
4. DevTools → **Network** → throttling **Offline**. Reload `/field`: it opens, and the status bar says **Offline**.
5. Record 10 entries (Record an entry → fill → Save entry). Put `TEST-10 #1` ... `TEST-10 #10` at the start of each note. After each one the list shows **Saved on phone, waiting to send**, and the status bar counts up to **10 waiting**.
6. Application → **IndexedDB** → `srca-field` → `entries`: 10 records with `status: "saved"`.
7. Close the tab, open `/field` again (still offline). The 10 entries are still there.
8. Set throttling back to **No throttling**. Without tapping anything, the badges go through Sending… to **Sent, waiting for review**, and the status bar says **All entries sent**.
9. Check the database: exactly 10 rows, 10 different ids, no duplicate notes.
   ```sql
   SELECT count(*) AS rows, count(DISTINCT entry_id) AS ids FROM field_entry WHERE note LIKE 'TEST-10 #%';
   SELECT note, count(*) FROM field_entry WHERE note LIKE 'TEST-10 #%' GROUP BY note HAVING count(*) > 1;  -- expect no rows
   ```
10. Tap **Sync now** again: still exactly 10 rows (a repeat send inserts nothing).

Run by Claude on 2026-12-01 with Playwright (`setOffline`, the same switch as DevTools Offline) at 360 px: all steps passed. Saved 10 / synced 0 → synced 10 / failed 0, SQL 10 rows / 10 ids / 0 duplicates, and a replay of all 10 gave `already_current` ×10.

## B. Real Android phone (must be done by a person; the laptop cannot prove these)
The phone must reach the app over **HTTPS** (service workers need a secure page; `localhost` only counts on the laptop itself). Use the deployed Beanstalk URL, or a tunnel to the laptop.
1. Chrome on Android, open `https://<site>/field`, sign in.
2. **Install:** Chrome menu (⋮) → **Add to Home screen** / **Install app**. The icon "SR&C Field" appears on the home screen. Opening it shows no address bar (standalone) and starts at `/field`.
3. Open the app once with signal, then turn on **airplane mode**.
4. Close the app completely (swipe it away), then open it from the home-screen icon. It must open, and the status bar says Offline.
5. Record 10 entries (`TEST-10 #1` ... `#10`). GPS must still find a position in airplane mode (GPS works without signal; on some phones it is slower, so use "Try GPS again").
6. Lock the phone for a minute, unlock it, and check all 10 are still listed as waiting.
7. Turn airplane mode off. Open the app. All 10 go to **Sent** without tapping anything, or tap **Sync now**.
8. Run the SQL in A.9 on the server: 10 rows, no duplicates.
9. Optional, for weak signal: try with one bar of signal, or walk out of coverage during sending. The result must still be 10 rows (retries are safe).

## C. Expired session
1. Record an entry with Network = Offline.
2. Sign out in another tab (or restart the server).
3. Go back online on `/field`. Expect the red "Your sign-in has expired... nothing will be lost" box, and the entry still **Saved on phone**.
4. Sign in again, return to `/field`, tap **Sync now**. The entry is sent. (Passed in Playwright on 2026-12-01.)

## D. Install check on desktop Chrome
- The address bar shows an **install icon** (monitor with an arrow) on `/field` → click → **Install**. The app opens in its own window.
- DevTools → Application → **Manifest**: name "SR&C Field", start URL `/field`, display `standalone`, both icons, and no errors under "Installability".
- Claude checked this through Chrome's own installability check (DevTools protocol `Page.getInstallabilityErrors`): **no errors** in a normal profile. (In a private window Chrome refuses install by design.)
- Lighthouse (class tool, IS 401): DevTools → Lighthouse → Accessibility. Note that current Lighthouse versions no longer have a "PWA/installable" category, so installability is checked in the Manifest panel instead.

## E. Multi-day offline gap (photo drafts)
Why: `srca.sid` lasts 8 hours, but a field worker can be out of signal for days. The `srca.fieldOwner` cookie (a UI hint only, never authorizes anything) now lasts **14 days**, so photo drafts stay visible to their owner after the session is gone.
1. Sign in as a field worker, open `/field` once with signal, then go offline (airplane mode).
2. Simulate the gap: the session is gone on the server (restart the server, or wait past 8 hours). The page stays cached.
3. Offline, record one **non-photo** entry and one **photo** entry (consent first). Both save and both show in the list. The status bar says "Your entries are safe on this phone. Sign in when you have signal to send them."
4. Go back online. The banner "Your sign-in has expired" and the same line show; nothing is lost; photo drafts are still listed.
5. Sign in as the **same** worker: all entries send, exactly one row each in the database, a replay changes nothing.
6. Repeat 1-4, then sign in as a **different** worker on the same phone: the first worker's drafts (photo and non-photo) are not listed, not sent and not deleted. Signing back in as the first worker shows them again.
7. Sign out: the `srca.fieldOwner` cookie is removed (DevTools > Application > Cookies, path `/field`).
8. The cookie's expiry in DevTools should be about 14 days out; `srca.sid` is still about 8 hours.
(Automated with Playwright on 2026-12-02; see HANDOFF "Offline session gap".)
