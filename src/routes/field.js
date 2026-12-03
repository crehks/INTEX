// Field web app (/field): a lean, low-bandwidth app for phones (under 1 MB first load).
// Offline-first: the two pages here are a shell with no personal data, so the service worker can cache them.
// Entries wait in the phone's IndexedDB queue and are sent one at a time to POST /field/api/sync.
// Anything personal or live (session, CSRF token, review status) comes only from /field/api/*, which is never cached.
const express = require('express');
const queries = require('../db');
const { requireLogin, requireRole } = require('../middleware/auth');
const { isDbDown, DB_DOWN_MESSAGE } = require('../dbDown');
const { ACCESS } = require('../access');
const { METRICS_BY_TYPE, METRIC_REQUIRED, WHOLE_NUMBER_UNITS, validateEntry, isUuid } = require('../fieldEntry');
const { attachPhoto, photoError } = require('../fieldPhoto');

const router = express.Router();

// Every staff role may use the field app (viewer or higher). Static files under /field/ are served earlier by express.static.
// Signed-out visitors go to the sign-in page; JSON callers get a 401.
router.use('/field', requireLogin, requireRole(ACCESS.fieldApp));

// Read projects and types fresh from the database; used to build the form and to validate it, so they never disagree.
async function loadLookups() {
  const [projects, entryTypes, metricTypes] = await Promise.all([
    queries.run('app-field-projects'),
    queries.run('app-field-entry-types'),
    queries.run('app-field-metric-types'),
  ]);
  return { projects, entryTypes, metricTypes };
}

// The service worker may keep shell pages, but shared caches (proxies) may not.
const shellHeaders = (res) => res.set('Cache-Control', 'private, no-cache');

// Home screen: the entry list is drawn in the browser, so this HTML is the same for every user.
router.get('/field', (req, res) => {
  shellHeaders(res);
  res.render('field/index', { layout: 'layouts/field', title: 'Field app' });
});

// Entry form. Projects and types are not personal, so they are baked into the page and work offline.
router.get('/field/new', async (req, res, next) => {
  try {
    const lookups = await loadLookups();
    // Rules passed to the browser as JSON in a non-executing script block (allowed by the strict CSP),
    // so the form offers the same metrics the server will accept.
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
    // No database: show the form with a note. 503 on purpose, so the service worker never caches this empty version.
    res.status(503).render('field/new', {
      layout: 'layouts/field', title: 'Record an entry', projects: [], entryTypes: [], metricTypes: [],
      rules: { metricsByType: {}, metricRequired: [], storyTypeId: null, wholeNumberMetrics: [] },
      dbDown: DB_DOWN_MESSAGE,
    });
  }
});

// Who is signed in, plus a fresh CSRF token, fetched before each sync so a long-cached page still sends the current token.
// A dead session answers 401, which the app shows as "sign in again".
router.get('/field/api/token', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ token: res.locals.csrfToken(), user_id: req.user.user_id, display_name: req.user.display_name });
});

// The signed-in worker's 10 newest entries with review status. Live data, never cached.
router.get('/field/api/my-entries', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    res.json({ entries: await queries.run('app-field-my-entries', [req.user.user_id]) });
  } catch (err) {
    console.error('[field/my-entries]', err);
    res.status(500).json({ status: 'error' });
  }
});

// One of the signed-in worker's own entries, shaped like the payload the form saves. The Edit button on an entry the office
// returned uses it when this phone has no local copy (another phone, or cleared storage). Never cached; only the owner can read it.
router.get('/field/api/entries/:id', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (req.user.isTest || !isUuid(req.params.id)) return res.status(404).json({ status: 'not_found' });
  try {
    const [entry] = await queries.run('app-field-entry-get', [req.params.id, req.user.user_id]);
    if (!entry) return res.status(404).json({ status: 'not_found' });
    const [metrics, consents, photos, types] = await Promise.all([
      queries.run('app-field-entry-metric-values', [entry.entry_id]),
      queries.run('app-field-photo-consents', [entry.entry_id]),
      queries.run('app-field-entry-photos', [entry.entry_id]),
      queries.run('app-field-entry-types'),
    ]);
    const type = types.find((t) => t.entry_type_id === entry.entry_type_id);
    // People are listed on the form only for a story; a photo's consent rows already on the server stay as they are.
    const people = type && type.code === 'story'
      ? consents.filter((c) => c.consent_scope !== 'photo' && !c.withdrawn_at).map((c) => ({
        person_name: c.person_name, consented: true, photo_consented: c.consent_scope === 'both',
        is_minor: c.is_minor, guardian_name: c.guardian_name || '',
      }))
      : [];
    return res.json({
      entry_id: entry.entry_id,
      review_status: entry.review_status,
      review_note: entry.review_note,
      photo_saved: photos.length > 0,
      payload: {
        entry_id: entry.entry_id, project_id: entry.project_id, entry_type_id: entry.entry_type_id,
        entry_date: typeof entry.entry_date === 'string' ? entry.entry_date : new Date(entry.entry_date).toISOString().slice(0, 10),
        note: entry.note, latitude: Number(entry.latitude), longitude: Number(entry.longitude),
        metrics: metrics.map((m) => ({ metric_type_id: m.metric_type_id, value: Number(m.value) })), consents: people,
      },
    });
  } catch (err) {
    console.error('[field/entry]', err);
    return res.status(500).json({ status: 'error' });
  }
});

// Sync replies are JSON and never cached.
function reply(res, code, body) {
  res.set('Cache-Control', 'no-store');
  return res.status(code).json(body);
}

// Only this endpoint accepts the larger body (a 150 KB photo grows to about 200 KB in base64).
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

// POST /field/api/sync: save one entry. Safe to repeat, so the offline queue can replay it:
// new UUID = insert (pending review); same UUID with a newer copy = replace; same or older copy = no change.
// Each case returns 200 "synced" so the phone can mark it sent.
router.post('/field/api/sync', syncJson, async (req, res) => {
  // Test accounts have no app_user row; 503 makes the phone keep the entry instead of losing it.
  if (req.user.isTest) return reply(res, 503, { status: 'test_account', message: 'Test accounts cannot send entries. Entries stay on this phone.' });
  try {
    const lookups = await loadLookups();
    const { errors, entry } = validateEntry(req.body, lookups);
    if (errors) return reply(res, 400, { status: 'invalid', errors });

    // recorded_by is the signed-in user, never a value from the request.
    const userId = req.user.user_id;

    const result = await queries.withTransaction(async (client) => {
      // Nobody can overwrite another person's entry by sending its UUID.
      const { rows: [owner] } = await queries.runOn(client, 'app-field-entry-lock', [entry.entry_id]);
      checkEntryOwner(owner, userId);

      // Newer-wins upsert; rowCount 0 means this copy is not newer than the stored one.
      const q9 = await queries.runOn(client, 'q09', [
        entry.entry_id, entry.project_id, entry.entry_type_id, entry.entry_date, userId, entry.device_id,
        entry.latitude, entry.longitude, entry.note, entry.recorded_at,
      ]);
      // A simultaneous first sync could insert the UUID after the check, so recheck ownership before committing.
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

      // Replace the entry's metrics with the newer version's, in the same transaction.
      if (applied) {
        await queries.runOn(client, 'app-entry-metrics-delete', [entry.entry_id]);
        for (const m of entry.metrics) {
          await queries.runOn(client, 'app-entry-metric-insert', [entry.entry_id, m.metric_type_id, m.value]);
        }

        if (entry.consent_scope === 'story' || (entry.consent_scope === 'both' && photos.length)) {
          // A photo-only consent is never reused as story consent.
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
    // The phone keeps the entry and retries; details go to the server log only.
    console.error('[field/sync]', err);
    return reply(res, 500, { status: 'error', message: 'The server could not save this entry. It will try again.' });
  }
});

module.exports = router;
