// Field queue: every entry is saved on the phone FIRST (IndexedDB), then sent. This is
// what makes the field app work with no signal, and what guarantees nothing is lost:
// an entry only leaves the "waiting" count after the server has confirmed it.
//
// Entry states (the badge on each card):
//   saved    on the phone, not sent yet
//   syncing  being sent right now
//   synced   the server confirmed it (then it waits for a reviewer)
//   failed   the last try did not work. `retryable` says whether we try again by
//            ourselves (no signal, server busy) or the person must fix it (invalid data)
//
// When we sync: right after the form is saved, every time a field page opens, when the
// browser reports it is back online (the "online" event), every 30 s while online for
// entries whose retry time has come, and when the person taps "Sync now".
// One entry at a time, oldest first, so a slow connection is not flooded.
//
// A 401 from the server never deletes anything; it only shows the sign-in line.
//
// Also: registers the service worker (offline pages) and drives the status bar.
// IndexedDB, the service worker and the online/offline events are not from IS 403 class
// code; Cameron approved them on 2026-12-01 (CLASS_SCOPE.md).
(function () {
  'use strict';

  // ---------------- IndexedDB: a small database inside the browser ----------------
  // Two "object stores" (like tables): entries (key = entry_id) and meta (key/value:
  // device id, last signed-in user, last sync time, sign-in-needed flag).
  const DB_NAME = 'srca-field';
  const DB_VERSION = 1;
  let dbPromise = null;

  function openDb() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        // Runs once per phone (or when DB_VERSION goes up): create the stores.
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('entries')) db.createObjectStore('entries', { keyPath: 'entry_id' });
          if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  // IndexedDB uses callbacks; this wraps one request in a Promise and resolves only when
  // the transaction has COMMITTED, so "saved" really means written to the phone.
  async function run(store, mode, work) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const req = work(t.objectStore(store));
      let result;
      if (req) req.onsuccess = () => { result = req.result; };
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }
  const getEntry = (id) => run('entries', 'readonly', (s) => s.get(id));
  const putEntry = (rec) => run('entries', 'readwrite', (s) => s.put(rec));
  const deleteEntry = (id) => run('entries', 'readwrite', (s) => s.delete(id));
  const allEntries = () => run('entries', 'readonly', (s) => s.getAll());
  async function getMeta(key) { const row = await run('meta', 'readonly', (s) => s.get(key)); return row ? row.value : undefined; }
  const setMeta = (key, value) => run('meta', 'readwrite', (s) => s.put({ key, value }));

  // Tell this page's UI that something changed (status bar, entry list).
  function notify() { window.dispatchEvent(new CustomEvent('srca:queue')); }

  // ---------------- Identity of this phone and of its person ----------------

  /** A random id for this phone, made once and kept (field_entry.device_id). */
  async function getDeviceId() {
    let id = await getMeta('deviceId');
    if (!id) { id = `phone-${crypto.randomUUID()}`; await setMeta('deviceId', id); }
    return id;
  }

  /**
   * The person last confirmed by the server. Each entry is tagged with it when saved,
   * so if someone else signs in on the same phone, their sync never sends (and never
   * shows) another person's entries.
   */
  const getUser = () => getMeta('user');

  function getPhotoOwnerId() {
    const match = document.cookie.match(/(?:^|;\s*)srca\.fieldOwner=(\d+)(?:;|$)/);
    return match ? Number(match[1]) : null;
  }

  // ---------------- Saving ----------------

  /**
   * Save (or re-save after an edit) one entry on the phone. Same entry_id = same entry;
   * recorded_at is set to NOW on every save, so the server keeps the newest version
   * (Q9 newer-wins) and a late, older copy can never overwrite it.
   * @param {object} payload the entry exactly as POST /field/api/sync expects it
   * @param {{project:string, type:string}} display names for the list (no extra lookups offline)
   */
  async function saveEntry(payload, display) {
    const existing = await getEntry(payload.entry_id);
    const user = await getUser();
    if (payload.photo || existing?.payload.photo || existing?.photo_saved) {
      const ownerId = getPhotoOwnerId();
      if (!ownerId || user?.user_id !== ownerId || (existing?.user_id && existing.user_id !== ownerId)) {
        throw new Error('Sign in to the account that owns this photo draft before saving.');
      }
    }
    const now = new Date().toISOString();
    const rec = {
      entry_id: payload.entry_id,
      payload: { ...payload, recorded_at: now },
      display,
      status: 'saved',
      retryable: true,
      attempts: 0,
      next_try_at: 0,
      last_error: null,
      last_errors: null,
      // An edit keeps the original owner; a new entry belongs to whoever is signed in.
      user_id: existing ? existing.user_id : (user ? user.user_id : null),
      created_at: existing ? existing.created_at : now,
      updated_at: now,
      synced_at: existing ? existing.synced_at : null,
      review_status: existing ? existing.review_status : null,
      photo_saved: existing ? existing.photo_saved === true : false,
      photo_preview: existing ? (existing.photo_preview || null) : null,
    };
    await putEntry(rec);
    notify();
    return rec;
  }

  // ---------------- Sending ----------------

  // Wait longer after each failure (5 s, 10 s, 20 s ... capped at 10 min), plus a little
  // randomness so many phones regaining signal at once do not all retry together.
  const backoff = (attempts) => Math.min(5000 * 2 ** (attempts - 1), 10 * 60 * 1000) + Math.floor(Math.random() * 2000);

  const isDue = (rec, manual) => rec.status === 'saved'
    || (rec.status === 'failed' && rec.retryable && (manual || rec.next_try_at <= Date.now()));

  let running = null;

  /**
   * Send every entry that is due. Only one run at a time; a second call while one is
   * running just waits for it. `manual` (Sync now) ignores the backoff wait.
   */
  function syncAll(options = {}) {
    if (!running) {
      running = runSync(options).catch((err) => { console.error('[field-queue]', err); }).finally(() => { running = null; notify(); });
    }
    return running;
  }

  async function runSync({ manual = false } = {}) {
    const due = (await allEntries()).filter((r) => isDue(r, manual)).sort((a, b) => a.updated_at.localeCompare(b.updated_at));
    if (due.length === 0) return;

    // One live session check + fresh CSRF token per batch (see field-sync.js).
    let session = await window.srcaFieldSync.getSession();
    if (session.kind === 'signedout') { await setMeta('needsLogin', true); return; }
    if (session.kind !== 'ok') return; // no signal: everything simply stays "saved"
    await setMeta('needsLogin', false);
    await setMeta('user', session.user);
    notify();

    for (const rec of due) {
      // Another person's entry on a shared phone: leave it for them.
      if ((rec.user_id || rec.payload.photo) && rec.user_id !== session.user.user_id) continue;
      rec.user_id = session.user.user_id;
      const sentAt = rec.payload.recorded_at;
      rec.status = 'syncing';
      await putEntry(rec);
      notify();

      let res = await window.srcaFieldSync.sendEntry(rec.payload, session.token);
      if (res.kind === 'csrf') {
        // Token changed between check and send (rare): refresh once and resend.
        session = await window.srcaFieldSync.getSession();
        const sameUser = session.kind === 'ok' && session.user.user_id === rec.user_id;
        res = sameUser
          ? await window.srcaFieldSync.sendEntry(rec.payload, session.token)
          : { kind: session.kind === 'retry' ? 'retry' : 'signedout', body: {} };
      }

      // Re-read: the person may have edited this entry while it was being sent. Then
      // the stored version is newer than what we sent, and it must go out too.
      const latest = (await getEntry(rec.entry_id)) || rec;
      const editedMeanwhile = latest.payload.recorded_at !== sentAt;
      latest.attempts = latest.attempts || 0;

      if (res.kind === 'synced') {
        await setMeta('lastSyncAt', new Date().toISOString());
        if (editedMeanwhile) {
          latest.status = 'saved';
        } else {
          if (res.body.photo_saved === true) {
            // Keep a compressed local preview for the edit form, while dropping the
            // upload bytes from the outgoing payload so edits do not re-upload it.
            latest.photo_preview = latest.payload.photo;
            delete latest.payload.photo;
            latest.photo_saved = true;
          }
          Object.assign(latest, {
            status: 'synced', retryable: false, attempts: 0, last_error: null, last_errors: null,
            synced_at: new Date().toISOString(), review_status: res.body.review_status || 'pending',
          });
        }
        await putEntry(latest);
        notify();
        continue;
      }

      if (res.kind === 'signedout') {
        // Back to "saved": nothing is lost, it goes as soon as they sign in again.
        latest.status = 'saved';
        await putEntry(latest);
        await setMeta('needsLogin', true);
        return;
      }

      if (editedMeanwhile) {
        latest.status = 'saved'; // the newer version gets its own try
      } else if (res.kind === 'invalid' || res.kind === 'forbidden') {
        // Sending it again unchanged would fail the same way: the person must look at it.
        const errors = (res.body && res.body.errors) || {};
        Object.assign(latest, {
          status: 'failed', retryable: false, last_errors: errors,
          last_error: res.kind === 'forbidden'
            ? 'This entry belongs to another staff account and was not sent.'
            : `The server could not accept this entry: ${Object.values(errors).join(' ')}`,
        });
      } else {
        latest.attempts += 1;
        Object.assign(latest, {
          status: 'failed', retryable: true, next_try_at: Date.now() + backoff(latest.attempts),
          last_error: 'No signal or the server is busy. It will try again by itself.',
        });
      }
      await putEntry(latest);
      notify();
      // A network failure means the next entries would fail too: stop and wait.
      if (res.kind === 'retry') return;
    }
  }

  // ---------------- Housekeeping ----------------

  // On every page open: an entry left "syncing" means the tab closed mid-send. Put it
  // back to "saved" (the server ignores a repeat of what it already has). Also keep only
  // the 50 newest SENT entries on the phone; unsent ones are never removed.
  async function tidy() {
    const all = await allEntries();
    for (const rec of all.filter((r) => r.status === 'syncing')) { rec.status = 'saved'; await putEntry(rec); }
    const sent = all.filter((r) => r.status === 'synced').sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    for (const old of sent.slice(50)) await deleteEntry(old.entry_id);
  }

  /** Entries for the person on this phone (unknown owner counts as theirs). */
  async function myEntries() {
    const user = await getUser();
    const all = await allEntries();
    const ownerId = getPhotoOwnerId();
    const mine = all.filter((r) => {
      if (r.payload.photo || r.photo_saved) return Boolean(ownerId && r.user_id === ownerId);
      return !user || !r.user_id || r.user_id === user.user_id;
    });
    return { mine, others: all.length - mine.length, user };
  }

  // ---------------- Status bar (on every field page) ----------------

  const $ = (id) => document.getElementById(id);
  function timeAgo(iso) {
    if (!iso) return 'Never synced';
    const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (mins < 1) return 'Last sync: just now';
    if (mins < 60) return `Last sync: ${mins} min ago`;
    return `Last sync: ${new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
  }

  async function renderStatus() {
    if (!$('status-bar')) return;
    const { mine } = await myEntries();
    const waiting = mine.filter((r) => r.status !== 'synced');
    const needsFix = waiting.filter((r) => r.status === 'failed' && !r.retryable).length;
    const online = navigator.onLine;
    const bar = $('status-bar');
    bar.dataset.state = !online ? 'offline' : running ? 'syncing' : waiting.length ? 'waiting' : 'ok';
    $('net-text').textContent = online ? (running ? 'Online, sending…' : 'Online') : 'Offline';
    $('queue-text').textContent = waiting.length === 0
      ? 'All entries sent'
      : `${waiting.length} waiting${needsFix ? ` (${needsFix} need${needsFix === 1 ? 's' : ''} a fix)` : ''}`;
    $('last-sync').textContent = timeAgo(await getMeta('lastSyncAt'));
    $('sync-now').disabled = Boolean(running);
    const needsLogin = Boolean(await getMeta('needsLogin'));
    $('login-needed').hidden = !needsLogin;
    // Offline or a 401: the plain reassurance line in the status bar.
    if ($('safe-line')) $('safe-line').hidden = online && !needsLogin;
  }

  // ---------------- Start-up ----------------

  async function start() {
    // The service worker makes /field open with no signal (see /field/sw.js). Scope
    // /field: it only ever sees the field app, never the public or admin site.
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/field/sw.js', { scope: '/field' }).catch((err) => console.error('[sw]', err));
    }
    await tidy();
    window.addEventListener('srca:queue', renderStatus);
    window.addEventListener('online', () => { notify(); syncAll(); });
    window.addEventListener('offline', notify);
    if ($('sync-now')) {
      $('sync-now').addEventListener('click', async () => {
        await syncAll({ manual: true });
        const r = $('sync-result');
        if (r) {
          const { mine } = await myEntries();
          const left = mine.filter((e) => e.status !== 'synced').length;
          r.textContent = !navigator.onLine ? 'No signal. Entries are safe on this phone and will send later.'
            : left ? `${left} still waiting. See the entries below.` : 'Everything is sent.';
        }
      });
    }
    // Retry timer for entries whose backoff has passed (cheap when nothing is due).
    setInterval(() => { if (navigator.onLine) syncAll(); }, 30000);
    // Refresh "x min ago" without a sync.
    setInterval(renderStatus, 60000);
    notify();
    // Confirm who owns this phone's queue even on its first visit, with no entries yet.
    if (navigator.onLine) {
      const session = await window.srcaFieldSync.getSession();
      if (session.kind === 'ok') {
        await setMeta('user', session.user);
        await setMeta('needsLogin', false);
      } else if (session.kind === 'signedout') {
        await setMeta('needsLogin', true);
      }
      notify();
      syncAll();
    }
  }

  window.srcaFieldQueue = { ready: start(), saveEntry, getEntry, syncAll, myEntries, getDeviceId, getUser, getMeta, getPhotoOwnerId };
}());
