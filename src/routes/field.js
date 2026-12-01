// Field web app (/field). The only low-bandwidth surface: under 1 MB first load,
// usable on slow 3G, system fonts, no images, no JS framework. It has its own lean
// layout (views/layouts/field.ejs) instead of the public site's, because it behaves
// like an app screen on a low-cost Android phone, not like a web page.
//
// Pass 1: a placeholder app screen plus the web app manifest. Later steps own:
//   Tue midday  - online entry form posting to the server -> review queue (Q10/Q11)
//   Tue evening - service worker, IndexedDB queue, offline save and sync (Q9, newer wins)
//   Wed (gated) - one compressed photo per entry, uploaded after the entry syncs
const express = require('express');
const { requireLogin, requireRole } = require('../middleware/auth');

const router = express.Router();

// Field staff are viewers, so every staff role may use the field app: viewer or higher.
// Static files under /field/ (manifest and icons now, the service worker later) are
// served by express.static in app.js before this router runs, so they stay public.
// Signed-out visitors are sent to /admin/login and brought back here afterwards.
router.use('/field', requireLogin, requireRole('viewer'));

router.get('/field', (req, res) => {
  res.render('field/index', { layout: 'layouts/field', title: 'Field app' });
});

// Field sync endpoint (stub until Tue evening). The only route that parses JSON.
// 32 KB fits one entry with its metrics and note many times over; photos never come
// through here (they upload separately, after the entry syncs). CSRF is checked
// app-wide from the X-CSRF-Token header (see middleware/csrf.js and docs/README.md
// for how the offline app gets a fresh token).
router.post('/field/api/sync', express.json({ limit: '32kb' }), (req, res) => {
  res.status(501).json({ status: 'not_implemented' });
});

module.exports = router;
