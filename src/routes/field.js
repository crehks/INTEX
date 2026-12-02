// Field web app (/field). The only low-bandwidth surface: under 1 MB first load,
// usable on slow 3G, system fonts, no images, no JS framework. It has its own lean
// layout (views/layouts/field.ejs) instead of the public site's, because it behaves
// like an app screen on a low-cost Android phone, not like a web page.
//
// Offline-first (PWA pass): the two pages below are an "app shell" that holds NO
// personal data, so the service worker (public/field/sw.js) can keep a copy on the
// phone and open them with no signal. Entries live in the phone's IndexedDB queue
// (public/js/field-queue.js) and are sent here one at a time by POST /field/api/sync.
// Anything personal or live (session check, CSRF token, review status) comes only from
// /field/api/*, which the service worker never caches.
const express = require('express');
const queries = require('../db');
const { requireLogin, requireRole } = require('../middleware/auth');
const { isDbDown, DB_DOWN_MESSAGE } = require('../dbDown');
const { ACCESS } = require('../access');
const { METRICS_BY_TYPE, METRIC_REQUIRED, WHOLE_NUMBER_UNITS, validateEntry } = require('../fieldEntry');
const { attachPhoto, photoError } = require('../fieldPhoto');

const router = express.Router();

// Field staff are viewers, so every staff role may use the field app: viewer or higher.
// Static files under /field/ (manifest, icons, service worker, offline page) are served
// by express.static in app.js before this router runs, so they stay public.
// Signed-out visitors are sent to /admin/login and brought back here afterwards;
// JSON callers get a 401 instead (requireLogin).
router.use('/field', requireLogin, requireRole(ACCESS.fieldApp));

// Projects, entry types and metric types, read fresh from the database. Used both to
// build the form and to validate what comes back, so the two can never disagree.
async function loadLookups() {
  const [projects, entryTypes, metricTypes] = await Promise.all([
    queries.run('app-field-projects'),
    queries.run('app-field-entry-types'),
    queries.run('app-field-metric-types'),
  ]);
  return { projects, entryTypes, metricTypes };
}

// The shell pages may be kept by the service worker, but never by shared caches
// (proxies), and the browser must check with the server when online.
const shellHeaders = (res) => res.set('Cache-Control', 'private, no-cache');

// Home screen: the entry list is drawn by field-home.js from the phone's queue plus
// GET /field/api/my-entries, so this HTML is the same for every user.
router.get('/field', (req, res) => {
  shellHeaders(res);
  res.render('field/index', { layout: 'layouts/field', title: 'Field app' });
});

// The entry form. Projects and types are organisation data (not personal), baked into
// the page so the form works offline with the last list the phone saw.
router.get('/field/new', async (req, res, next) => {
  try {
    const lookups = await loadLookups();
    // Rules handed to the browser script as JSON (in a non-executing <script
    // type="application/json"> block, which the strict CSP allows), so the form shows
    // the same metrics per type that the server will accept.
    const rules = {
      metricsByType: Object.fromEntries(lookups.entryTypes.map((t) => [t.entry_type_id, (METRICS_BY_TYPE[t.code] || [])
        .map((code) => lookups.metricTypes.find((m) => m.code === code))
        .filter(Boolean)
        .map((m) => m.metric_type_id)])),
      metricRequired: lookups.entryTypes.filter((t) => METRIC_REQUIRED.has(t.code)).map((t) => t.entry_type_id),
      storyTypeId: (lookups.entryTypes.find((t) => t.code === 'story') || {}).entry_type_id,
      wholeNumberMetrics: lookups.metricTypes.filter((m) => WHOLE_NUMBER_UNITS.has(m.unit)).map((m) => m.metric_type_id),
    };
    shellHeaders(res);
    res.render('field/new', { layout: 'layouts/field', title: 'Record an entry', ...lookups, rules });
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    // No database: show the form's shell with a note. Status 503 on purpose: the service
    // worker only keeps 200 pages, so this empty version is never saved for offline use.
    res.status(503).render('field/new', {
      layout: 'layouts/field', title: 'Record an entry', projects: [], entryTypes: [], metricTypes: [],
      rules: { metricsByType: {}, metricRequired: [], storyTypeId: null, wholeNumberMetrics: [] },
      dbDown: DB_DOWN_MESSAGE,
    });
  }
});

// Who is signed in, plus a fresh CSRF token. Called right before each sync batch, so a
// page cached for days still sends the session's CURRENT token. no-store: never cached
// by the browser, and the service worker never intercepts /field/api/*.
// A dead session answers 401 here (requireLogin), which the app shows as "sign in again".
router.get('/field/api/token', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ token: res.locals.csrfToken(), user_id: req.user.user_id, display_name: req.user.display_name });
});

// The signed-in worker's 10 newest entries with review status (approved, returned with
// a note). Live data: online only, never cached.
router.get('/field/api/my-entries', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json({ entries: await queries.run('app-field-my-entries', [req.user.user_id]) });
  } catch (err) {
    console.error('[field/my-entries]', err);
    res.status(500).json({ status: 'error' });
  }
});

// Every sync reply is JSON and never cached.
function reply(res, code, body) {
  res.set('Cache-Control', 'no-store');
  return res.status(code).json(body);
}

// A 150 KB JPEG grows to 200 KB in base64. Only this endpoint accepts the larger
// body, with room for the entry and its consent records.
const parseSyncJson = express.json({ limit: '232kb' });
function syncJson(req, res, next) {
  parseSyncJson(req, res, (err) => {
    if (!err) return next();
    if (err.status === 413) {
      return reply(res, 413, { status: 'invalid', errors: { photo: 'This upload is too large. Use a JPEG of 150 KB or less.' } });
    }
    if (err.status === 400) {
      return reply(res, 400, { status: 'invalid', errors: { entry: 'This entry could not be read. Reopen it and try saving it again.' } });
    }
    return next(err);
  });
}

function checkEntryOwner(entry, userId) {
  if (entry && entry.recorded_by !== userId) {
    const error = new Error('This entry belongs to another staff member and was not changed.');
    error.code = 'ENTRY_OWNER';
    throw error;
  }
}

/**
 * POST /field/api/sync: save ONE entry. Idempotent, so the offline queue can safely
 * replay it any number of times:
 *  - new UUID              -> inserted, pending review
 *  - same UUID, newer copy -> replaces the stored entry and its metrics, back to pending
 *  - same UUID, same/older -> nothing changes (a retry, or a stale copy from another tab)
 * Each case returns 200 with status "synced", so the phone can mark it sent.
 * CSRF: X-CSRF-Token header, checked app-wide (middleware/csrf.js).
 * Body: one JSON entry with an optional JPEG and the consent of everyone shown.
 */
router.post('/field/api/sync', syncJson, async (req, res) => {
  // Local test accounts have no app_user row, so their entries can't be recorded_by
  // anyone. 503 makes the phone keep the entry ("Waiting to send") instead of losing it.
  if (req.user.isTest) return reply(res, 503, { status: 'test_account', message: 'Test accounts cannot send entries. Entries stay on this phone.' });
  try {
    const lookups = await loadLookups();
    const { errors, entry } = validateEntry(req.body, lookups);
    if (errors) return reply(res, 400, { status: 'invalid', errors });

    // recorded_by is the signed-in user, never a value from the request.
    const userId = req.user.user_id;

    const result = await queries.withTransaction(async (client) => {
      // One person can never overwrite another's entry by sending its UUID.
      const { rows: [owner] } = await queries.runOn(client, 'app-field-entry-lock', [entry.entry_id]);
      checkEntryOwner(owner, userId);

      // Q9: newer-wins upsert. rowCount 0 = this copy is not newer than the stored one.
      const q9 = await queries.runOn(client, 'q09', [
        entry.entry_id, entry.project_id, entry.entry_type_id, entry.entry_date, userId, entry.device_id,
        entry.latitude, entry.longitude, entry.note, entry.recorded_at,
      ]);
      // A simultaneous first sync can insert the UUID after the initial SELECT.
      // Recheck ownership before committing any changes made by that upsert.
      const stored = owner || (await queries.runOn(client, 'app-field-entry-lock', [entry.entry_id])).rows[0];
      checkEntryOwner(stored, userId);

      const applied = q9.rowCount > 0;
      if (!applied && !entry.photo) return { applied, reviewStatus: stored.review_status };
      const { rows: photos } = entry.photo
        ? await queries.runOn(client, 'app-field-entry-photos', [entry.entry_id])
        : { rows: [] };
      if (!applied && !photos.length) {
        throw photoError('This entry has a newer version. Reopen it and save it again to send the photo.');
      }

      // Replace this entry's metrics with the newer version's, in the same transaction.
      if (applied) {
        await queries.runOn(client, 'app-entry-metrics-delete', [entry.entry_id]);
        for (const m of entry.metrics) {
          await queries.runOn(client, 'app-entry-metric-insert', [entry.entry_id, m.metric_type_id, m.value]);
        }

        if (entry.consent_scope === 'story' || (entry.consent_scope === 'both' && photos.length)) {
          // A photo-only consent is never reused as story consent on a later edit.
          const { rows: existing } = await queries.runOn(client, 'app-field-photo-consents', [entry.entry_id]);
          const have = new Set(existing.filter((row) => row.consent_scope !== 'photo').map((row) => row.person_name.toLowerCase()));
          for (const c of entry.consents) {
            if (have.has(c.person_name.toLowerCase())) continue;
            await queries.runOn(client, 'app-entry-consent-insert', [entry.entry_id, c.person_name, c.is_minor, c.guardian_name, entry.recorded_at]);
          }
        }
      }
      if (entry.photo) await attachPhoto(client, entry, photos);
      return { applied, created: !owner, reviewStatus: stored.review_status, photoSaved: Boolean(entry.photo) };
    });

    return reply(res, 200, {
      status: 'synced',
      entry_id: entry.entry_id,
      applied: result.applied,
      outcome: !result.applied ? 'already_current' : result.created ? 'created' : 'updated',
      review_status: result.applied ? 'pending' : result.reviewStatus,
      photo_saved: result.photoSaved === true,
    });
  } catch (err) {
    if (err.code === 'ENTRY_OWNER') {
      return reply(res, 403, { status: 'forbidden', message: err.message });
    }
    if (err.code === 'PHOTO_INVALID') {
      return reply(res, 400, { status: 'invalid', errors: { photo: err.message } });
    }
    // The phone keeps the entry and retries later; the details go to the server log only.
    console.error('[field/sync]', err);
    return reply(res, 500, { status: 'error', message: 'The server could not save this entry. It will try again.' });
  }
});

module.exports = router;
