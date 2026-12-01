# How the field app works with no signal (presentation notes)

Plain-language answers for questions in the pitch. The code is commented in the same words: `public/field/sw.js`, `public/js/field-queue.js`, `public/js/field-sync.js`.

## The problem it solves
Ruth records visits in villages with no signal. Before, she wrote on paper and retyped it later. Now she records on her phone anywhere, and it sends itself when signal returns: nothing lost, nothing sent twice.

## The five browser features, one sentence each
None of these were in our IS 403 class code. Cameron approved them because the brief requires offline use (`INTEX/CLASS_SCOPE.md`).

| Feature | What it is | What we use it for |
|---|---|---|
| **Web app manifest** (`/field/manifest.webmanifest`) | A small JSON file describing the app: name, icons, colors, start page. | Lets the phone "install" the field app on the home screen. It opens full screen like an app, at `/field`. |
| **Service worker** (`/field/sw.js`) | A script the browser keeps between visits and runs between the page and the network. | When there is no signal, it answers from saved copies, so the app still opens. |
| **Cache API** | The service worker's storage for saved copies of files. | Holds the "app shell": the two field pages, CSS, JS, icons and an offline page. |
| **IndexedDB** | A small database inside the browser that survives closing the app. | The entry queue. Every entry is saved here first, with a status. |
| **`online` / `offline` events** | The browser announces when the connection comes and goes. | When signal returns, sending starts by itself. "Sync now" and a 30-second timer are backups. |

## What happens when Ruth taps "Save entry"
1. The form checks the entry (same rules the server uses).
2. It is written to IndexedDB with a UUID made on the phone (`crypto.randomUUID()`) and status **saved**. It is now safe even if the battery dies.
3. If there is signal, it is sent right away (**syncing**). The server answers, then the entry becomes **synced** and waits for a reviewer.
4. With no signal it stays **saved**. The status bar says "Offline, N waiting".
5. When signal returns, the queue sends entries **one at a time, oldest first**.
6. If a send fails (no signal, server busy) it becomes **failed** and retries by itself: after 5 s, then 10 s, 20 s and so on, up to every 10 min. If the server says the data is wrong, it shows **"Needs a fix"** with the reason, and Ruth taps Edit.

## "Why can't it make duplicates?"
The phone makes each entry's ID (a UUID) once, before it is ever sent. The server stores entries by that ID (Q9). Sending the same entry again, for example because the reply was lost on a bad connection, finds the same ID and changes nothing. We tested this by re-sending all 10 test entries: 0 new rows.

## "What if she edits an entry?"
Editing keeps the same ID and stamps a newer "recorded at" time. The server keeps the newest version (newer wins). If a reviewer had already approved it, the change goes back to "pending" so a person checks it again. An older copy arriving late is ignored.

## "How does it log in when she is offline?"
- She signs in once with signal. The browser keeps the session cookie (8 hours, httpOnly, so scripts cannot read it).
- Each sync first asks the server for a fresh security token (CSRF) and only then sends. The token is never taken from the saved page, which could be days old.
- If the session has expired, the server says so (401). Sending stops, **every entry stays on the phone**, and the app shows "Your sign-in has expired... nothing will be lost" with a Sign in again button. After signing in, Sync now sends everything.

## "Can the saved copies leak someone's data?"
No.
- The saved pages contain no personal data: no names, no entries, no security token. The entry list is drawn on the phone from its own queue.
- Anything personal or live (the token, the review status, the sync itself) comes from `/field/api/*`, which the service worker never caches.
- Each queued entry remembers who recorded it. If someone else signs in on the same phone, their sync skips those entries.

## "Does it break the 1 MB / slow 3G rule?"
No. First load of both field pages is 28,238 bytes (`npm run budget`, 2026-12-01), including the service worker and offline page. The service worker also saves the two install icons (31 KB) on that first visit, so the full first visit is about 59 KB. After that, the app opens from the phone.

## How we tested it
Playwright drove a real Chromium with its network switched off (`setOffline`), the same switch as DevTools "Offline". Results are in `INTEX/HANDOFF.md` (2026-12-01) and the checklist in `docs/field-offline-test.md`.
