// Admin site: staff sign-in/sign-out, the dashboard, and role-gated placeholders for
// features built in later passes. Every page under /admin except the sign-in page
// needs a signed-in user (requireLogin); some also need a minimum role (requireRole).
// CSRF is checked app-wide (app.js) on every POST, including sign-in and sign-out.
const express = require('express');
const queries = require('../db');
const { verifyPassword } = require('../password');
const { requireLogin, requireRole, hasRole, safeReturnPath } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/rateLimit');
const { isUuid } = require('../fieldEntry');
const testAccounts = require('../testAccounts');
const { ACCESS } = require('../access');
const { isDbDown, DB_DOWN_MESSAGE } = require('../dbDown');

const router = express.Router();

// One message for every sign-in failure (unknown email, wrong password, deactivated
// account), so the form never reveals which emails have accounts.
const GENERIC_FAILURE = 'That email and password do not match an active staff account. Check both and try again.';

// Failed sign-ins always take at least this long, plus a little random jitter. scrypt
// already makes both paths slow, but padding to a floor hides the smaller timing
// differences (a database miss is faster than a hit) and slows guessing a bit more.
const FAILURE_FLOOR_MS = 600;
function padFailure(startedAt) {
  const wait = FAILURE_FLOOR_MS + Math.floor(Math.random() * 200) - (Date.now() - startedAt);
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, wait)));
}

// One sign-in page for office staff and field staff (design notes 2026-12-01). `next` is
// empty unless a page sent the person here (e.g. /field when their session expired);
// empty means "go where this role works": field staff (viewer) to the field app,
// editors and admins to the dashboard. Chosen by role, never by a box the user ticks.
const loginView = (overrides) => ({
  layout: 'layouts/admin',
  title: 'Sign in',
  email: '',
  next: '',
  error: null,
  notice: null,
  testLogins: testAccounts.listed(), // empty unless local test accounts are on
  ...overrides,
});
const homeFor = (role) => (role === 'viewer' ? '/field' : '/admin');
const askedReturn = (value) => (typeof value === 'string' && value !== '' ? safeReturnPath(value) : '');

// Short address for staff to remember or bookmark.
router.get('/login', (req, res) => res.redirect('/admin/login'));

// ---------- Sign in ----------

router.get('/admin/login', (req, res) => {
  const next = askedReturn(req.query.next);
  // Already signed in: skip the form. (A deactivated user is caught by requireLogin there.)
  if (req.session.userId && req.session.mfaPassed) return res.redirect(next || '/admin');
  const notice = req.query.signedout === '1' ? 'You are signed out.' : null;
  return res.render('admin/login', loginView({ next, notice }));
});

router.post('/admin/login', loginLimiter, async (req, res, next) => {
  const startedAt = Date.now();
  const email = typeof req.body.email === 'string' ? req.body.email.trim() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const returnTo = askedReturn(req.body.next);

  try {
    // Over-long input is refused without a database call (254 = the email column's
    // size); scrypt still runs below so the timing matches every other failure.
    const looksValid = email.length > 0 && email.length <= 254 && password.length > 0 && password.length <= 1024;

    // Local test accounts first (src/testAccounts.js): no database involved. A test
    // email never falls through to the database, so the two can't be confused.
    const testUser = looksValid ? testAccounts.signIn(email, password) : null;
    let user = testUser;
    let passwordOk = Boolean(testUser);
    if (!testUser) {
      let found = [];
      if (looksValid && !testAccounts.isTestEmail(email)) {
        try {
          found = await queries.run('app-login-user', [email]);
        } catch (err) {
          if (!isDbDown(err)) throw err;
          // No database: say so plainly instead of a generic error page.
          console.error('[login] database not reachable:', err.message);
          return res.status(503).render('admin/login', loginView({
            email, next: returnTo,
            error: testAccounts.enabled()
              ? 'The database is not connected, so staff accounts can\'t sign in right now. Use one of the test accounts listed below.'
              : 'The database is not connected, so nobody can sign in right now. Try again once it is up.',
          }));
        }
      }
      [user] = found;
      // verifyPassword runs scrypt even when there is no user (against a dummy hash).
      passwordOk = await verifyPassword(password, user && user.password_hash);
    }

    if (!user || !passwordOk) {
      await padFailure(startedAt);
      return res.status(401).render('admin/login', loginView({ email, next: returnTo, error: GENERIC_FAILURE }));
    }

    // New session id on sign-in, so a session id planted or seen before sign-in
    // (session fixation) is worthless afterwards. Old values, including the old CSRF
    // token, are discarded; the next form gets a fresh token.
    req.session.regenerate((regenErr) => {
      if (regenErr) return next(regenErr);
      req.session.userId = user.user_id;
      // Marks a local test account, so requireLogin never looks it up in the database.
      if (user.isTest) req.session.testAccount = true;

      // ===================== MFA HOOK (TOTP, Thursday) =====================
      // The password is correct. When app_user.mfa_enabled_at is set, the TOTP step
      // goes HERE, before the session is marked as fully signed in:
      //   if (user.mfa_enabled_at) {
      //     req.session.mfaPassed = false;            // requireLogin keeps refusing
      //     return req.session.save(() => res.redirect(
      //       `/admin/login/totp?next=${encodeURIComponent(returnTo)}`));
      //   }
      // The TOTP route then checks the code against the decrypted mfa_secret_enc and
      // only then sets mfaPassed = true. Until it exists, password alone signs in.
      // =====================================================================
      req.session.mfaPassed = true;

      // Save before redirecting so the next request already sees the signed-in session.
      return req.session.save((saveErr) => (saveErr ? next(saveErr) : res.redirect(returnTo || homeFor(user.role))));
    });
  } catch (err) {
    return next(err);
  }
});

// ---------- Sign out ----------
// A POST (with the CSRF token, checked app-wide) rather than a link, so another site
// cannot sign staff out by embedding /admin/logout in an image or link.
router.post('/admin/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    // Remove the browser's cookie too; the server-side session is already gone.
    res.clearCookie('srca.sid', { httpOnly: true, sameSite: 'lax', secure: req.secure });
    return res.redirect('/admin/login?signedout=1');
  });
});

// ---------- Everything else under /admin needs a signed-in user ----------
// Registered after the sign-in/sign-out routes so those stay reachable. Unknown
// /admin/* URLs also hit this first, so a signed-out visitor cannot probe which admin
// pages exist.
router.use('/admin', requireLogin);

// Sidebar counts (design notes: the number of waiting items beside each tool's name).
// Read on every staff page so the numbers are never stale; both are small queries.
// A failure only hides the counts, it never blocks the page.
router.use('/admin', async (req, res, next) => {
  try {
    // Only count what this person may open (src/access.js), so no number hints at data
    // their role can't see.
    const counts = {};
    if (hasRole(req.user, ACCESS.reviewQueue)) counts.pendingReview = (await queries.run('q10')).length;
    if (hasRole(req.user, ACCESS.inquiries)) counts.overdueInquiries = (await queries.run('q08')).length;
    res.locals.navCounts = counts;
  } catch (err) {
    console.error('[admin] sidebar counts unavailable:', err.message);
    res.locals.navCounts = {};
  }
  next();
});

// Dashboard. The IS 403 "meaningful metric for logged-in users": live counts from the
// database, each tied to the job a reviewer does next.
router.get('/admin', requireRole(ACCESS.dashboard), async (req, res, next) => {
  try {
    const [pendingRows, overdueRows, [approved]] = await Promise.all([
      queries.run('q10'), // Q10 review queue: entries waiting for review
      queries.run('q08'), // Q8: inquiries with no staff reply after 5 business days
      queries.run('app-approved-this-month'),
    ]);
    res.render('admin/dashboard', {
      layout: 'layouts/admin',
      title: 'Dashboard',
      metrics: {
        pendingReview: pendingRows.length,
        overdueInquiries: overdueRows.length,
        approvedThisMonth: approved.approved,
      },
      countedAt: new Date(),
    });
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    // No database: the dashboard still renders, with a note instead of the counts.
    res.render('admin/dashboard', { layout: 'layouts/admin', title: 'Dashboard', metrics: null, dbDown: DB_DOWN_MESSAGE, countedAt: new Date() });
  }
});

// Test accounts (local only) have no row in app_user, so they cannot be the reviewer on
// an approval or return. Say so instead of letting the database refuse it.
function refuseTestAccount(req, res, next) {
  if (!req.user.isTest) return next();
  setFlash(req, 'error', 'Test accounts can look around but cannot approve or return entries. Sign in with a real staff account to do that.');
  return res.redirect('/admin/review');
}

// Placeholders for later passes, already behind their final role rules so the rules
// can be tested now. Each renders the shared admin placeholder.
const placeholder = (title, intro) => (req, res) => res.render('admin/placeholder', {
  layout: 'layouts/admin', title, intro,
});

// ---------- Review queue (editor and admin) ----------
// Only approved entries count on the public site (Q1 reads review_status = 'approved'),
// so this page is the gate between a field worker's phone and the Home page numbers.

// One-time messages after approve/return. Post/redirect/get: the action redirects back to
// the queue and the message rides in the session, so a reload never repeats the action.
function setFlash(req, kind, message) { req.session.flash = { kind, message }; }
function takeFlash(req) { const f = req.session.flash || null; delete req.session.flash; return f; }

// The schema's CHECK field_entry_ck2 (reviewed_by <> recorded_by) is the real rule; the
// database refuses the update and we turn that error into a sentence, never a stack trace.
const isOwnEntryViolation = (err) => err && err.code === '23514' && err.constraint === 'field_entry_ck2';
const OWN_ENTRY_MESSAGE = 'You recorded this entry, so another editor or admin has to review it. Nothing was changed.';

router.get('/admin/review', requireRole(ACCESS.reviewQueue), async (req, res, next) => {
  try {
    const [entries, metrics, consents] = await Promise.all([
      queries.run('q10'), // Q10: pending entries, oldest first
      queries.run('app-review-metrics'),
      queries.run('app-review-consents'),
    ]);
    // Earlier review of a now-pending entry = it was edited after that review. Optional:
    // if the audit-read grant is missing (older database), the page still works, no label.
    const prior = await queries.run('app-review-prior').catch((err) => { console.error('[review/prior]', err.message); return []; });
    const priorMap = Object.fromEntries(prior.map((r) => [r.entity_id, r]));
    // Attach each entry's metric values and consent rows (two small queries plus a
    // grouping here, instead of one wide query that repeats every entry per metric).
    const byEntry = (rows) => rows.reduce((map, r) => {
      (map[r.entry_id] = map[r.entry_id] || []).push(r);
      return map;
    }, {});
    const metricMap = byEntry(metrics);
    const consentMap = byEntry(consents);
    const queue = entries.map((e) => ({ ...e, prior: priorMap[e.entry_id] || null, metrics: metricMap[e.entry_id] || [], consents: consentMap[e.entry_id] || [] }));
    res.render('admin/review', {
      layout: 'layouts/admin', title: 'Review queue', queue, flash: takeFlash(req),
    });
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    res.render('admin/review', { layout: 'layouts/admin', title: 'Review queue', queue: [], dbDown: DB_DOWN_MESSAGE, flash: takeFlash(req) });
  }
});

// Approve: Q11 (the update and its audit_log row in one statement). CSRF is checked
// app-wide from the hidden _csrf field in the form.
router.post('/admin/review/:id/approve', requireRole(ACCESS.reviewQueue), refuseTestAccount, async (req, res, next) => {
  const id = req.params.id;
  if (!isUuid(id)) { setFlash(req, 'error', 'That entry could not be found.'); return res.redirect('/admin/review'); }
  try {
    const rows = await queries.run('q11', [id, req.user.user_id]);
    // No row back = missing, or someone else already reviewed it (two reviewers at once).
    if (rows.length) setFlash(req, 'ok', 'Entry approved. It now counts toward the public results.');
    else setFlash(req, 'error', 'That entry was already reviewed by someone else, or no longer exists. Nothing was changed.');
  } catch (err) {
    if (!isOwnEntryViolation(err)) return next(err);
    setFlash(req, 'error', OWN_ENTRY_MESSAGE);
  }
  return res.redirect('/admin/review');
});

// Return (reject) with a note the field worker will see on their phone.
router.post('/admin/review/:id/reject', requireRole(ACCESS.reviewQueue), refuseTestAccount, async (req, res, next) => {
  const id = req.params.id;
  const note = typeof req.body.review_note === 'string' ? req.body.review_note.trim() : '';
  if (!isUuid(id)) { setFlash(req, 'error', 'That entry could not be found.'); return res.redirect('/admin/review'); }
  if (note.length < 5 || note.length > 500) {
    setFlash(req, 'error', 'To return an entry, write a short note (5 to 500 characters) telling the field worker what to fix.');
    return res.redirect(`/admin/review#entry-${id}`);
  }
  try {
    const rows = await queries.run('app-reject-entry', [id, req.user.user_id, note]);
    if (rows.length) setFlash(req, 'ok', 'Entry returned with your note. It will not appear on the public site.');
    else setFlash(req, 'error', 'That entry was already reviewed by someone else, or no longer exists. Nothing was changed.');
  } catch (err) {
    if (!isOwnEntryViolation(err)) return next(err);
    setFlash(req, 'error', OWN_ENTRY_MESSAGE);
  }
  return res.redirect('/admin/review');
});

router.get('/admin/export', requireRole(ACCESS.crmExport), placeholder(
  'CRM export',
  'Download contacts and inquiries as a CSV file. Built in a later pass.',
));
router.get('/admin/users', requireRole(ACCESS.staffAccounts), placeholder(
  'Staff accounts',
  'Add staff, change roles and deactivate accounts. Built in a later pass.',
));
// Tabs from the team design notes (manage inquiries, the Lite CRM, publish updates and
// results, photo/consent management). Behind their intended role rules now; the tools
// themselves are later passes. Inquiries already save from the public form (POST /contact).
router.get('/admin/inquiries', requireRole(ACCESS.inquiries), placeholder(
  'Inquiries',
  'Every message from the public inquiry form, newest first, with the 5-day reply flag, an owner, and the AI draft reply. New inquiries are already being saved; this list is built in a later pass.',
));
router.get('/admin/crm', requireRole(ACCESS.crm), placeholder(
  'Lite CRM',
  'Partners, donors and everyone who has sent an inquiry: notes, extra contacts, an owner and a status from New to Partner/Donor. Built in a later pass.',
));
router.get('/admin/updates', requireRole(ACCESS.content), placeholder(
  'Updates and results',
  'Edit public pages, results, business profiles and stories as drafts, then publish them, with version history. Built in a later pass.',
));
router.get('/admin/photos', requireRole(ACCESS.photosConsent), placeholder(
  'Photos and consent',
  'Who agreed to each photo and story, and when. Withdraw an item to take it off the public site. Built in a later pass.',
));

module.exports = router;
