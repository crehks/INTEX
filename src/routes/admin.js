// Staff area: sign-in/out, dashboard, review queue, inquiries, lite CRM, CRM export, content (CMS) and photo consent.
// Everything under /admin except the sign-in page needs a login; each route then names the lowest role allowed.
const express = require('express');
const queries = require('../db');
const { verifyPassword, hashPassword } = require('../password');
const staffAccounts = require('../staffAccounts');
const { requireLogin, requireRole, hasRole, safeReturnPath } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/rateLimit');
const { isUuid } = require('../fieldEntry');
const { sendPhoto } = require('../fieldPhoto');
const { setFieldOwner, clearFieldOwner } = require('../middleware/session');
const testAccounts = require('../testAccounts');
const { ACCESS } = require('../access');
const { isDbDown, DB_DOWN_MESSAGE } = require('../dbDown');
const { sendEmail } = require('../integrations/mail');
const { toCsv } = require('../csv');
const config = require('../config');
const ai = require('../integrations/ai');

const router = express.Router();

// One message for every sign-in failure so the form never reveals which emails have accounts.
const GENERIC_FAILURE = 'That email and password do not match an active staff account. Check both and try again.';

// Failed sign-ins always take about the same time, so response speed doesn't reveal whether an email exists.
const FAILURE_FLOOR_MS = 600;
function padFailure(startedAt) {
  const wait = FAILURE_FLOOR_MS + Math.floor(Math.random() * 200) - (Date.now() - startedAt);
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, wait)));
}

// One sign-in page for all staff. After sign-in, field staff (viewer) go to /field and everyone else to /admin,
// unless a page sent them here with a safe ?next= address.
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

// Short address for staff to bookmark.
router.get('/login', (req, res) => res.redirect('/admin/login'));

// Sign in

router.get('/admin/login', (req, res) => {
  const next = askedReturn(req.query.next);
  // Already signed in: skip the form.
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
    // Over-long input is refused without a database call; scrypt still runs below so timing matches other failures.
    const looksValid = email.length > 0 && email.length <= 254 && password.length > 0 && password.length <= 1024;

    // Local test accounts are checked first and never fall through to the database.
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
          // Database down: say so instead of showing a generic error page.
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
      // verifyPassword runs even when there is no user, so timing stays the same.
      passwordOk = await verifyPassword(password, user && user.password_hash);
    }

    if (!user || !passwordOk) {
      await padFailure(startedAt);
      return res.status(401).render('admin/login', loginView({ email, next: returnTo, error: GENERIC_FAILURE }));
    }

    // New session id at sign-in, so a session id seen before sign-in (session fixation) is useless.
    req.session.regenerate((regenErr) => {
      if (regenErr) return next(regenErr);
      req.session.userId = user.user_id;
      // Marks a local test account so requireLogin skips the database lookup.
      if (user.isTest) req.session.testAccount = true;

      // MFA (TOTP) goes here once built: check the code before setting mfaPassed. Until then a password alone signs in.
      req.session.mfaPassed = true;

      // Save before redirecting so the next request sees the signed-in session.
      return req.session.save((saveErr) => {
        if (saveErr) return next(saveErr);
        if (user.isTest) clearFieldOwner(req, res);
        else setFieldOwner(req, res, user.user_id);
        return res.redirect(returnTo || homeFor(user.role));
      });
    });
  } catch (err) {
    return next(err);
  }
});

// Sign out
// A POST (CSRF-protected), not a link, so another site cannot sign staff out.
router.post('/admin/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    // Also remove the browser's cookie.
    res.clearCookie('srca.sid', { httpOnly: true, sameSite: 'lax', secure: req.secure });
    clearFieldOwner(req, res);
    return res.redirect('/admin/login?signedout=1');
  });
});

// Everything below needs a signed-in user. Registered after sign-in so those pages stay reachable,
// and unknown /admin/* URLs also require login so visitors cannot probe which pages exist.
router.use('/admin', requireLogin);

// Staff pages hold personal details, so tell browsers not to cache them (the Back button can't reopen a page after sign-out).
// Routes that set their own Cache-Control override this.
router.use('/admin', (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

// Sidebar counts of waiting items. A failure only hides the counts; it never blocks the page.
router.use('/admin', async (req, res, next) => {
  try {
    // Only count what this role may open, so a number never hints at hidden data.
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

// Dashboard: live counts from the database (the IS 403 metric for logged-in users).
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
    // Database down: show the dashboard with a note instead of counts.
    res.render('admin/dashboard', { layout: 'layouts/admin', title: 'Dashboard', metrics: null, dbDown: DB_DOWN_MESSAGE, countedAt: new Date() });
  }
});

// Test accounts have no app_user row, so they cannot approve or return entries; say so plainly.
function refuseTestAccount(req, res, next) {
  if (!req.user.isTest) return next();
  setFlash(req, 'error', 'Test accounts can look around but cannot approve or return entries. Sign in with a real staff account to do that.');
  return res.redirect('/admin/review');
}

// Review queue (editor and admin)
// Only approved entries reach the public site, so this is the gate between a field phone and the home page numbers.

// One-time message after an action. The action redirects, so reloading never repeats it.
function setFlash(req, kind, message) { req.session.flash = { kind, message }; }
function takeFlash(req) { const f = req.session.flash || null; delete req.session.flash; return f; }

// The database rule (reviewer can't be the recorder) is the real check; we only turn its error into a sentence.
const isOwnEntryViolation = (err) => err && err.code === '23514' && err.constraint === 'field_entry_ck2';
const OWN_ENTRY_MESSAGE = 'You recorded this entry, so another editor or admin has to review it. Nothing was changed.';

router.get('/admin/review', requireRole(ACCESS.reviewQueue), async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const view = { layout: 'layouts/admin', title: 'Review queue' };
  if (req.user.isTest) return res.render('admin/review', { ...view, queue: [], flash: takeFlash(req) });
  try {
    const [entries, metrics, consents, photos] = await Promise.all([
      queries.run('q10'), // Q10: pending entries, oldest first
      queries.run('app-review-metrics'),
      queries.run('app-review-consents'),
      queries.run('app-review-photos'),
    ]);
    // Shows when an entry was edited after an earlier review. Optional: the page still works without it.
    const prior = await queries.run('app-review-prior').catch((err) => { console.error('[review/prior]', err.message); return []; });
    const priorMap = Object.fromEntries(prior.map((r) => [r.entity_id, r]));
    // Group metrics, consents and photos under their entry.
    const byEntry = (rows) => rows.reduce((map, r) => {
      (map[r.entry_id] = map[r.entry_id] || []).push(r);
      return map;
    }, {});
    const metricMap = byEntry(metrics);
    const consentMap = byEntry(consents);
    const photoMap = byEntry(photos);
    const queue = entries.map((e) => ({
      ...e,
      prior: priorMap[e.entry_id] || null,
      metrics: metricMap[e.entry_id] || [],
      consents: consentMap[e.entry_id] || [],
      photos: photoMap[e.entry_id] || [],
    }));
    res.render('admin/review', { ...view, queue, flash: takeFlash(req) });
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    res.render('admin/review', { ...view, queue: [], dbDown: DB_DOWN_MESSAGE, flash: takeFlash(req) });
  }
});

router.get('/admin/review/photos/:id.jpg', requireRole(ACCESS.reviewQueue), async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  if (req.user.isTest) return res.status(403).end();
  try {
    const [photo] = isUuid(req.params.id) ? await queries.run('app-review-photo', [req.params.id]) : [];
    return await sendPhoto(res, photo, 'private, no-store');
  } catch (err) {
    return next(err);
  }
});

// Approve: one statement updates the entry and writes the audit row.
router.post('/admin/review/:id/approve', requireRole(ACCESS.reviewQueue), refuseTestAccount, async (req, res, next) => {
  const id = req.params.id;
  if (!isUuid(id)) { setFlash(req, 'error', 'That entry could not be found.'); return res.redirect('/admin/review'); }
  try {
    const rows = await queries.run('q11', [id, req.user.user_id]);
    // No row back means missing or already reviewed by someone else.
    if (rows.length) setFlash(req, 'ok', 'Entry approved. It now counts toward the public results.');
    else setFlash(req, 'error', 'That entry was already reviewed by someone else, or no longer exists. Nothing was changed.');
  } catch (err) {
    if (!isOwnEntryViolation(err)) return next(err);
    setFlash(req, 'error', OWN_ENTRY_MESSAGE);
  }
  return res.redirect('/admin/review');
});

// Return an entry with a note the field worker sees.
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

// Inquiries (editor and admin)
// These hold personal details, so editor and above only. Writes are POSTs (CSRF-checked), refused for test accounts, and redirect afterwards.

// Ids in the address are plain integers; anything else is a 404 with no database call.
const ID_PATTERN = /^[1-9]\d{0,8}$/;
const SMALLINT_MAX = 32767;
const INT_MAX = 2147483647;

// Read one list filter. A bad value is dropped and reported; valid values go to the query as bind parameters, never into SQL text.
function readFilter(raw, max) {
  if (raw === undefined || raw === '') return { value: null, bad: false };
  if (typeof raw === 'string' && ID_PATTERN.test(raw) && Number(raw) <= max) return { value: Number(raw), bad: false };
  return { value: null, bad: true };
}

router.get('/admin/inquiries', requireRole(ACCESS.inquiries), async (req, res, next) => {
  const filters = {
    type: readFilter(req.query.type, SMALLINT_MAX),
    status: readFilter(req.query.status, SMALLINT_MAX),
    owner: readFilter(req.query.owner, INT_MAX),
    pillar: readFilter(req.query.pillar, SMALLINT_MAX),
  };
  const ignored = Object.entries(filters).filter(([, f]) => f.bad).map(([name]) => name);
  const view = { layout: 'layouts/admin', title: 'Inquiries', flash: takeFlash(req), ignored };
  try {
    const [rows, overdueRows, types, statuses, owners, pillars] = await Promise.all([
      // Filters in order: type, status, owner, pillar (NULL means any).
      queries.run('q07', [filters.type.value, filters.status.value, filters.owner.value, filters.pillar.value]),
      queries.run('q08'), // Q8: inquiries with no staff reply after 5 business days
      queries.run('app-inquiry-types'),
      queries.run('app-crm-statuses'),
      queries.run('app-staff-owners'),
      queries.run('app-focus-areas'),
    ]);
    // Overdue = listed by the 5-day overdue query.
    const overdue = new Set(overdueRows.map((r) => r.inquiry_id));
    const inquiries = rows.map((r) => ({ ...r, overdue: overdue.has(r.inquiry_id) }));
    res.render('admin/inquiries', {
      ...view,
      inquiries,
      overdueShown: inquiries.filter((r) => r.overdue).length,
      overdueTotal: overdueRows.length,
      options: { types, statuses, owners, pillars },
      selected: { type: filters.type.value, status: filters.status.value, owner: filters.owner.value, pillar: filters.pillar.value },
    });
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    res.render('admin/inquiries', {
      ...view, dbDown: DB_DOWN_MESSAGE, inquiries: [], overdueShown: 0, overdueTotal: 0,
      options: { types: [], statuses: [], owners: [], pillars: [] }, selected: {},
    });
  }
});

// Test accounts can read inquiries but not change them (no app_user row to record the change).
function refuseTestInquiryWrite(req, res, next) {
  if (!req.user.isTest) return next();
  setFlash(req, 'error', 'Test accounts can look around but cannot change inquiries. Sign in with a real staff account to do that.');
  return res.redirect(ID_PATTERN.test(req.params.id) ? `/admin/inquiries/${req.params.id}` : '/admin/inquiries');
}

// Load the inquiry named in the address; a bad or unknown id is a 404.
async function loadInquiry(req, res, next) {
  if (!ID_PATTERN.test(req.params.id) || Number(req.params.id) > INT_MAX) return next('route');
  try {
    const [inquiry] = await queries.run('app-inquiry-detail', [Number(req.params.id)]);
    if (!inquiry) return next('route');
    req.inquiry = inquiry;
    return next();
  } catch (err) {
    return next(err);
  }
}

const inquiryPath = (inquiry) => `/admin/inquiries/${inquiry.inquiry_id}`;

router.get('/admin/inquiries/:id', requireRole(ACCESS.inquiries), loadInquiry, async (req, res, next) => {
  try {
    const { inquiry } = req;
    const [focus, notes, replies, statuses, owners, overdueRows, triageRows, draftRows, types, focusAreas] = await Promise.all([
      queries.run('app-inquiry-focus', [inquiry.inquiry_id]),
      queries.run('app-inquiry-notes', [inquiry.account_id]),
      queries.run('app-inquiry-replies', [inquiry.inquiry_id]),
      queries.run('app-crm-statuses'),
      queries.run('app-staff-owners'),
      queries.run('q08'),
      queries.run('app-ai-triage-get', [inquiry.inquiry_id]),
      queries.run('app-ai-draft-latest', [inquiry.inquiry_id]),
      queries.run('app-inquiry-types'),
      queries.run('app-focus-areas'),
    ]);
    // Same overdue rule as the list.
    const overdue = overdueRows.some((r) => r.inquiry_id === inquiry.inquiry_id);
    const draft = draftRows[0] || null;
    res.render('admin/inquiry', {
      layout: 'layouts/admin', title: `Inquiry from ${inquiry.full_name}`,
      inquiry, focus, notes, replies, statuses, owners, overdue, flash: takeFlash(req),
      triage: triageRows[0] || null, draft, types, focusAreas,
      aiConfigured: ai.isConfigured(), valueTiers: ai.VALUE_TIERS,
      defaultSubject: draft ? draft.subject : 'Re: your message to Solomon Rise & Care Association',
      defaultBody: draft ? draft.body : '',
    });
  } catch (err) {
    next(err);
  }
});

// AI triage and draft reply. A staff member presses the button, so bots can't spend money. Only the message text goes
// to the model (no name, email or phone). The result is saved as a suggestion and a draft; nothing is sent or assigned.
// Every call is logged and capped per 24 hours to bound cost.
router.post('/admin/inquiries/:id/ai', requireRole(ACCESS.inquiries), refuseTestInquiryWrite, loadInquiry, async (req, res, next) => {
  try {
    const { inquiry } = req;
    const id = inquiry.inquiry_id;
    if (inquiry.closed_at) {
      setFlash(req, 'error', 'This inquiry is closed, so AI triage is not available for it.');
    } else if (!ai.isConfigured()) {
      setFlash(req, 'error', 'AI unavailable: the AI assistant is switched off. Triage and reply by hand; nothing was changed.');
    } else if ((await queries.run('app-ai-triage-get', [id])).length) {
      setFlash(req, 'error', 'This inquiry already has an AI suggestion.');
    } else {
      const [{ calls }] = await queries.run('app-ai-run-count');
      if (calls >= config.ai.dailyCap) {
        await queries.run('app-ai-run-insert', [config.ai.model, ai.PROMPT_VERSION, 'fallback', null, null]);
        setFlash(req, 'error', `AI unavailable: the daily limit of ${config.ai.dailyCap} AI requests has been reached. Triage and reply by hand; it frees up as the last 24 hours roll over.`);
      } else {
        const [types, focusAreas, focus, owners] = await Promise.all([
          queries.run('app-ai-lookups'), queries.run('app-focus-areas'),
          queries.run('app-inquiry-focus', [id]), queries.run('app-staff-owners'),
        ]);
        const result = await ai.triageInquiry({
          message: inquiry.message, typeLabel: inquiry.type, focusNames: focus.map((f) => f.name),
          givingRange: inquiry.giving_range, isOrganization: inquiry.is_organization, types, focusAreas,
        });
        const usage = result.usage || {};
        if (!result.available) {
          // A failed call still counts toward the cap and is logged.
          if (result.called) await queries.run('app-ai-run-insert', [config.ai.model, ai.PROMPT_VERSION, 'failed', usage.inputTokens ?? null, usage.outputTokens ?? null]);
          setFlash(req, 'error', 'AI unavailable right now. Triage and reply by hand; nothing was changed. You can try again in a minute.');
        } else {
          const v = result.value;
          const [run] = await queries.run('app-ai-run-insert', [result.model, result.promptVersion, 'ok', usage.inputTokens ?? null, usage.outputTokens ?? null]);
          // Suggested owner = the default owner of the chosen type (so no staff names go to the model), if still active.
          const typeRow = types.find((t) => t.inquiry_type_id === v.typeId);
          const owner = typeRow && owners.some((o) => o.user_id === typeRow.default_owner_user_id) ? typeRow.default_owner_user_id : null;
          try {
            await queries.run('app-ai-triage-insert', [id, run.ai_run_id, v.typeId, v.focusAreaId, v.valueTier, v.isSpam, owner]);
          } catch (err) {
            if (err.code === '23505') {
              setFlash(req, 'error', 'This inquiry already has an AI suggestion.');
              return res.redirect(inquiryPath(inquiry));
            }
            throw err;
          }
          if (v.draft) await queries.run('app-ai-draft-insert', [id, inquiry.contact_id, v.draft.subject, v.draft.body, run.ai_run_id]);
          setFlash(req, 'ok', v.isSpam
            ? 'AI suggests this is spam. Check it before relying on it; no draft reply was made.'
            : `AI suggestion saved${v.draft ? ' with a draft reply in the reply box' : (v.draftDropped ? ' (its draft reply was discarded because it did not pass the safety checks)' : '')}. Check it before relying on it.`);
        }
      }
    }
    return res.redirect(inquiryPath(inquiry));
  } catch (err) {
    return next(err);
  }
});

// Record staff's decision on the AI suggestion. The AI's own answer is never changed, so we can measure how often it is overridden.
router.post('/admin/inquiries/:id/ai-review', requireRole(ACCESS.inquiries), refuseTestInquiryWrite, loadInquiry, async (req, res, next) => {
  try {
    const { inquiry } = req;
    const [types, focusAreas, owners] = await Promise.all([
      queries.run('app-inquiry-types'), queries.run('app-focus-areas'), queries.run('app-staff-owners'),
    ]);
    const wholeNumber = (v) => (typeof v === 'string' && ID_PATTERN.test(v) ? Number(v) : null);
    const type = types.find((t) => t.inquiry_type_id === wholeNumber(req.body.type_id));
    const focusArea = focusAreas.find((f) => f.focus_area_id === wholeNumber(req.body.focus_area_id));
    const tier = ai.VALUE_TIERS.includes(req.body.value_tier) ? req.body.value_tier : null;
    const ownerRaw = req.body.owner_user_id;
    const owner = ownerRaw === '' || ownerRaw === undefined ? null : owners.find((o) => o.user_id === wholeNumber(ownerRaw));
    if (!type || !focusArea || !tier || (ownerRaw !== '' && ownerRaw !== undefined && !owner)) {
      setFlash(req, 'error', 'Choose a type, a focus area, a value and (optionally) an owner from the lists.');
    } else {
      const rows = await queries.run('app-ai-triage-review', [
        inquiry.inquiry_id, type.inquiry_type_id, focusArea.focus_area_id, tier,
        req.body.is_spam === 'on', owner ? owner.user_id : null, req.user.user_id,
      ]);
      if (rows.length) setFlash(req, 'ok', 'Your review is saved. It shows how often the AI suggestion needed changing. To assign the owner, use "Set owner" above.');
      else setFlash(req, 'error', 'This inquiry has no AI suggestion to review.');
    }
    return res.redirect(inquiryPath(inquiry));
  } catch (err) {
    return next(err);
  }
});

// Status, owner and note changes are shared by the inquiry page and the CRM page. Each one changes the row and writes its
// audit_log row in one transaction, so neither exists without the other. They return the one-time message to show.
async function changeStatus(req, account, rawStatus) {
  const statusId = readFilter(rawStatus, SMALLINT_MAX).value;
  const statuses = await queries.run('app-crm-statuses');
  const chosen = statuses.find((s) => s.crm_status_id === statusId);
  if (!chosen) return { kind: 'error', message: 'Choose one of the listed statuses.' };
  if (chosen.crm_status_id === account.crm_status_id) return { kind: 'ok', message: `Status for ${account.name} is already ${chosen.label}. Nothing was changed.` };
  await queries.withTransaction(async (client) => {
    await queries.runOn(client, 'app-account-status-update', [account.account_id, chosen.crm_status_id]);
    await queries.runOn(client, 'app-audit-insert', [req.user.user_id, 'crm_status_change', 'crm_account', String(account.account_id), `Status ${account.status} to ${chosen.label}`]);
  });
  return { kind: 'ok', message: `Status for ${account.name} set to ${chosen.label}.` };
}

async function changeOwner(req, account, raw) {
  const ownerId = raw === '' ? null : readFilter(raw, INT_MAX).value;
  const owners = await queries.run('app-staff-owners');
  const chosen = ownerId === null ? null : owners.find((o) => o.user_id === ownerId);
  if (raw !== '' && !chosen) return { kind: 'error', message: 'Choose one of the listed staff members, or "Unassigned".' };
  await queries.withTransaction(async (client) => {
    await queries.runOn(client, 'app-account-owner-update', [account.account_id, chosen ? chosen.user_id : null]);
    await queries.runOn(client, 'app-audit-insert', [req.user.user_id, 'crm_owner_change', 'crm_account', String(account.account_id),
      `Owner ${account.owner || 'Unassigned'} to ${chosen ? chosen.display_name : 'Unassigned'}`]);
  });
  return { kind: 'ok', message: chosen ? `Owner for ${account.name} set to ${chosen.display_name}.` : `${account.name} is now unassigned.` };
}

async function addNote(req, account, inquiryId, rawBody) {
  const body = typeof rawBody === 'string' ? rawBody.trim() : '';
  if (body.length < 1 || body.length > 2000) return { kind: 'error', message: 'Write a note of 1 to 2000 characters.' };
  await queries.withTransaction(async (client) => {
    const { rows: [note] } = await queries.runOn(client, 'app-note-insert', [account.account_id, inquiryId, req.user.user_id, body]);
    // The note text stays out of the audit log (it can hold personal details); the row says who wrote one and when.
    await queries.runOn(client, 'app-audit-insert', [req.user.user_id, 'crm_note_add', 'crm_account', String(account.account_id), `Note ${note.note_id} added`]);
  });
  return { kind: 'ok', message: 'Note added.' };
}

// The inquiry query names the account `account`; the CRM page's query names it `name`.
const inquiryAccount = (inquiry) => ({
  account_id: inquiry.account_id, name: inquiry.account, status: inquiry.status, crm_status_id: inquiry.crm_status_id, owner: inquiry.owner,
});

// Set the account's CRM status.
router.post('/admin/inquiries/:id/status', requireRole(ACCESS.inquiries), refuseTestInquiryWrite, loadInquiry, async (req, res, next) => {
  try {
    const flash = await changeStatus(req, inquiryAccount(req.inquiry), req.body.crm_status_id);
    setFlash(req, flash.kind, flash.message);
    return res.redirect(inquiryPath(req.inquiry));
  } catch (err) {
    return next(err);
  }
});

// Set or clear the account's owner.
router.post('/admin/inquiries/:id/owner', requireRole(ACCESS.inquiries), refuseTestInquiryWrite, loadInquiry, async (req, res, next) => {
  try {
    const flash = await changeOwner(req, inquiryAccount(req.inquiry), req.body.owner_user_id);
    setFlash(req, flash.kind, flash.message);
    return res.redirect(inquiryPath(req.inquiry));
  } catch (err) {
    return next(err);
  }
});

// Add a staff note to the account.
router.post('/admin/inquiries/:id/note', requireRole(ACCESS.inquiries), refuseTestInquiryWrite, loadInquiry, async (req, res, next) => {
  try {
    const flash = await addNote(req, inquiryAccount(req.inquiry), req.inquiry.inquiry_id, req.body.body);
    setFlash(req, flash.kind, flash.message);
    return res.redirect(inquiryPath(req.inquiry));
  } catch (err) {
    return next(err);
  }
});

// Log a reply: send the email first, then record it, so a failed send is never logged as sent.
// The logged reply clears the 5-day flag.
router.post('/admin/inquiries/:id/reply', requireRole(ACCESS.inquiries), refuseTestInquiryWrite, loadInquiry, async (req, res, next) => {
  try {
    const { inquiry } = req;
    const subject = typeof req.body.subject === 'string' ? req.body.subject.trim() : '';
    const body = typeof req.body.body === 'string' ? req.body.body.trim() : '';
    if (inquiry.closed_at) setFlash(req, 'error', 'This inquiry is closed, so a reply can no longer be logged on it.');
    else if (subject.length < 1 || subject.length > 200) setFlash(req, 'error', 'Give the reply a subject of 1 to 200 characters.');
    else if (body.length < 5 || body.length > 4000) setFlash(req, 'error', 'Write the reply you sent, 5 to 4000 characters.');
    else {
      try {
        await sendEmail({ to: inquiry.email, subject, text: body });
      } catch (err) {
        console.error('[inquiry reply] email not sent:', err.message);
        setFlash(req, 'error', 'The email could not be sent, so nothing was logged. Try again in a minute.');
        return res.redirect(inquiryPath(inquiry));
      }
      await queries.run('app-reply-insert', [inquiry.inquiry_id, inquiry.contact_id, subject, req.user.user_id, body]);
      setFlash(req, 'ok', `Reply logged as sent to ${inquiry.full_name}. The 5-day flag is cleared.`);
    }
    return res.redirect(inquiryPath(inquiry));
  } catch (err) {
    return next(err);
  }
});

// Close the inquiry (it then drops out of the overdue list and sidebar count).
router.post('/admin/inquiries/:id/close', requireRole(ACCESS.inquiries), refuseTestInquiryWrite, loadInquiry, async (req, res, next) => {
  try {
    const { inquiry } = req;
    const rows = await queries.run('app-inquiry-close', [inquiry.inquiry_id, req.user.user_id]);
    if (rows.length) setFlash(req, 'ok', 'Inquiry closed.');
    else setFlash(req, 'error', 'This inquiry was already closed. Nothing was changed.');
    return res.redirect(inquiryPath(inquiry));
  } catch (err) {
    return next(err);
  }
});

// Delete an inquiry (admin only). Two steps: a confirm page, then a CSRF POST. Its logged replies and drafts are deleted with it
// (they hold the sender's details); the account's notes stay, they just stop pointing at the inquiry. The audit row keeps no personal details.
router.get('/admin/inquiries/:id/delete', requireRole(ACCESS.inquiryDelete), loadInquiry, async (req, res, next) => {
  try {
    const [counts] = await queries.run('app-inquiry-delete-counts', [req.inquiry.inquiry_id]);
    res.render('admin/inquiry-delete', { layout: 'layouts/admin', title: `Delete inquiry from ${req.inquiry.full_name}`, inquiry: req.inquiry, counts, flash: takeFlash(req) });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/inquiries/:id/delete', requireRole(ACCESS.inquiryDelete), refuseTestInquiryWrite, loadInquiry, async (req, res, next) => {
  try {
    const { inquiry } = req;
    if (req.body.confirm !== 'yes') {
      setFlash(req, 'error', 'Confirm the delete on the confirmation page. Nothing was deleted.');
      return res.redirect(`${inquiryPath(inquiry)}/delete`);
    }
    const id = inquiry.inquiry_id;
    const deleted = await queries.withTransaction(async (client) => {
      const { rows: [counts] } = await queries.runOn(client, 'app-inquiry-delete-counts', [id]);
      await queries.runOn(client, 'app-inquiry-notes-detach', [id]);
      await queries.runOn(client, 'app-inquiry-emails-delete', [id]);
      const { rows } = await queries.runOn(client, 'app-inquiry-delete', [id]);
      if (!rows.length) return false;
      await queries.runOn(client, 'app-audit-insert', [req.user.user_id, 'inquiry_delete', 'inquiry', String(id),
        `Deleted inquiry ${id} (${counts.replies} replies, ${counts.drafts} drafts; ${counts.notes} notes kept on the account)`]);
      return true;
    });
    setFlash(req, deleted ? 'ok' : 'error', deleted ? 'Inquiry deleted.' : 'That inquiry was already deleted. Nothing was changed.');
    return res.redirect('/admin/inquiries');
  } catch (err) {
    return next(err);
  }
});

// CRM export (admin only)
// The download is a POST so a link or image on another site can't trigger it.
router.get('/admin/export', requireRole(ACCESS.crmExport), (req, res) => {
  res.render('admin/export', { layout: 'layouts/admin', title: 'CRM export', flash: takeFlash(req) });
});

router.post('/admin/export', requireRole(ACCESS.crmExport), async (req, res, next) => {
  // The export is logged to audit_log against a staff member, so test accounts are refused.
  if (req.user.isTest) {
    setFlash(req, 'error', 'Test accounts can look around but cannot export. Sign in with a real admin account to do that.');
    return res.redirect('/admin/export');
  }
  try {
    // One transaction: read the rows and write the audit row together, so neither exists without the other.
    const rows = await queries.run('q16', [req.user.user_id, 'CRM export (CSV download)']);
    const csv = toCsv(
      ['Account', 'Organization', 'Status', 'Owner', 'Contact', 'Email', 'Country'],
      rows.map((r) => [r.name, r.is_organization ? 'Yes' : 'No', r.status, r.owner, r.full_name, r.email, r.country_code]),
    );
    // Dated in Honiara time (the office's day).
    const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Pacific/Guadalcanal' });
    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="srca-crm-export-${day}.csv"`,
      'Cache-Control': 'no-store', // personal details: never kept by a browser or proxy cache
    });
    return res.send(csv);
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    setFlash(req, 'error', DB_DOWN_MESSAGE);
    return res.redirect('/admin/export');
  }
});

// Staff accounts (admin only)
// Admins add staff, change a name or role, deactivate or reactivate, and set a temporary password. Accounts are never deleted
// (entries, reviews, notes and the audit log point at them). Every change writes an audit_log row in the same statement.
// A temporary password is shown once, on the page right after it is made, and only its scrypt hash is stored.

const USER_ID_PATTERN = /^[1-9][0-9]{0,9}$/;
const userIdOf = (v) => (typeof v === 'string' && USER_ID_PATTERN.test(v) ? Number(v) : null);

// Test accounts have no app_user row, so they can look at the page but not change anything.
function refuseTestAccounts(back) {
  return (req, res, next) => {
    if (!req.user.isTest) return next();
    setFlash(req, 'error', 'Test accounts can look around but cannot change staff accounts. Sign in with a real admin account to do that.');
    return res.redirect(typeof back === 'function' ? back(req) : back);
  };
}

// The one-time temporary password rides in the server-side session for a single redirect, then is gone after it is shown.
function takeTempPassword(req) {
  const shown = req.session.tempPassword || null;
  delete req.session.tempPassword;
  return shown;
}

const usersView = (req, extra) => ({
  layout: 'layouts/admin', title: 'Staff accounts', roles: staffAccounts.ROLES, roleLabel: staffAccounts.roleLabel,
  flash: takeFlash(req), tempPassword: takeTempPassword(req), errors: {}, values: { email: '', display_name: '', role: 'viewer' }, ...extra,
});

router.get('/admin/users', requireRole(ACCESS.staffAccounts), async (req, res, next) => {
  try {
    res.render('admin/users', usersView(req, { users: await queries.run('app-user-list') }));
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    res.render('admin/users', usersView(req, { users: [], dbDown: DB_DOWN_MESSAGE }));
  }
});

router.post('/admin/users', requireRole(ACCESS.staffAccounts), refuseTestAccounts('/admin/users'), async (req, res, next) => {
  const { values, errors } = staffAccounts.readNewStaff(req.body);
  const again = async (status, message) => {
    const users = await queries.run('app-user-list');
    return res.status(status).render('admin/users', usersView(req, { users, errors, values, flash: message ? { kind: 'error', message } : null }));
  };
  try {
    if (testAccounts.isTestEmail(values.email)) errors.email = 'That address is reserved for a local test account.';
    if (Object.keys(errors).length) return await again(422);
    const tempPassword = staffAccounts.makeTempPassword();
    const rows = await queries.run('app-user-insert', [values.email, values.display_name, values.role, await hashPassword(tempPassword), req.user.user_id]);
    req.session.tempPassword = { email: values.email, name: values.display_name, password: tempPassword, why: 'new' };
    setFlash(req, 'ok', `${values.display_name} can now sign in. Give them the temporary password below; they choose their own at first sign-in.`);
    return res.redirect(`/admin/users/${rows[0].user_id}`);
  } catch (err) {
    // 23505 = unique violation: the email already has an account (the index ignores upper/lower case).
    if (err.code === '23505') { errors.email = 'Someone already has an account with that email.'; return again(422).catch(next); }
    if (!isDbDown(err)) return next(err);
    setFlash(req, 'error', DB_DOWN_MESSAGE);
    return res.redirect('/admin/users');
  }
});

// One person: edit, reset password, deactivate.
async function loadStaff(req, res, next) {
  const id = userIdOf(req.params.id);
  if (id === null) return res.status(404).render('error', { title: 'Not found', message: 'That staff account could not be found.' });
  try {
    const [person] = await queries.run('app-user-get', [id]);
    if (!person) return res.status(404).render('error', { title: 'Not found', message: 'That staff account could not be found.' });
    res.locals.person = person;
    return next();
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    setFlash(req, 'error', DB_DOWN_MESSAGE);
    return res.redirect('/admin/users');
  }
}

const personView = (req, res, extra) => ({
  layout: 'layouts/admin', title: res.locals.person.display_name, person: res.locals.person, roles: staffAccounts.ROLES,
  roleLabel: staffAccounts.roleLabel, isSelf: res.locals.person.user_id === req.user.user_id,
  flash: takeFlash(req), tempPassword: takeTempPassword(req), errors: {}, ...extra,
});

router.get('/admin/users/:id', requireRole(ACCESS.staffAccounts), loadStaff, (req, res) => {
  res.render('admin/user', personView(req, res, { values: { display_name: res.locals.person.display_name, role: res.locals.person.role } }));
});

const backToPerson = (req) => `/admin/users/${encodeURIComponent(req.params.id)}`;

router.post('/admin/users/:id', requireRole(ACCESS.staffAccounts), refuseTestAccounts(backToPerson), loadStaff, async (req, res, next) => {
  const { person } = res.locals;
  const { values, errors } = staffAccounts.readStaffEdit(req.body);
  // Changing your own role could lock you out of this page; ask another admin.
  if (person.user_id === req.user.user_id && values.role !== person.role) errors.role = 'You cannot change your own role. Ask another admin.';
  if (Object.keys(errors).length) return res.status(422).render('admin/user', personView(req, res, { errors, values }));
  try {
    const rows = await queries.run('app-user-update', [person.user_id, values.display_name, values.role, req.user.user_id]);
    if (!rows.length) {
      setFlash(req, 'error', 'That change was refused: it would leave the site with no active admin. Make someone else an admin first.');
    } else {
      setFlash(req, 'ok', 'Saved. A role change applies on their next click.');
    }
    return res.redirect(backToPerson(req));
  } catch (err) {
    return next(err);
  }
});

router.post('/admin/users/:id/reset-password', requireRole(ACCESS.staffAccounts), refuseTestAccounts(backToPerson), loadStaff, async (req, res, next) => {
  const { person } = res.locals;
  try {
    const tempPassword = staffAccounts.makeTempPassword();
    await queries.run('app-user-password-reset', [person.user_id, await hashPassword(tempPassword), req.user.user_id]);
    req.session.tempPassword = { email: person.email, name: person.display_name, password: tempPassword, why: 'reset' };
    setFlash(req, 'ok', 'New temporary password made. Their old password no longer works.');
    return res.redirect(backToPerson(req));
  } catch (err) {
    return next(err);
  }
});

// Deactivate and reactivate share one handler; the password and role stay as they were.
const setActive = (active) => async (req, res, next) => {
  const { person } = res.locals;
  if (!active && person.user_id === req.user.user_id) {
    setFlash(req, 'error', 'You cannot deactivate your own account. Ask another admin.');
    return res.redirect(backToPerson(req));
  }
  try {
    const rows = await queries.run('app-user-active', [person.user_id, active, req.user.user_id]);
    if (!rows.length) setFlash(req, 'error', 'That change was refused: it would leave the site with no active admin.');
    else setFlash(req, 'ok', active ? `${person.display_name} can sign in again.` : `${person.display_name} is deactivated. They cannot sign in, and any open session ends on their next click.`);
    return res.redirect(backToPerson(req));
  } catch (err) {
    return next(err);
  }
};
router.post('/admin/users/:id/deactivate', requireRole(ACCESS.staffAccounts), refuseTestAccounts(backToPerson), loadStaff, setActive(false));
router.post('/admin/users/:id/reactivate', requireRole(ACCESS.staffAccounts), refuseTestAccounts(backToPerson), loadStaff, setActive(true));

// Change my password (any signed-in role)
// Also where someone with a temporary password lands until they choose their own (requireLogin sends them here).
const passwordView = (req, extra) => ({
  layout: 'layouts/admin', title: 'Change password', forced: Boolean(req.user.must_change_password),
  minLength: staffAccounts.MIN_PASSWORD, errors: {}, flash: takeFlash(req), ...extra,
});

router.get('/admin/password', requireRole(ACCESS.dashboard), (req, res) => res.render('admin/password', passwordView(req)));

router.post('/admin/password', requireRole(ACCESS.dashboard), async (req, res, next) => {
  if (req.user.isTest) {
    return res.status(403).render('admin/password', passwordView(req, { errors: { current: 'Test accounts use the shared test password and cannot change it.' } }));
  }
  const current = typeof req.body.current === 'string' ? req.body.current : '';
  const next1 = typeof req.body.password === 'string' ? req.body.password : '';
  const confirm = typeof req.body.confirm === 'string' ? req.body.confirm : '';
  const errors = {};
  try {
    const [row] = await queries.run('app-user-hash', [req.user.user_id]);
    if (!current || current.length > 1024 || !(await verifyPassword(current, row && row.password_hash))) errors.current = 'That is not your current password.';
    const problem = staffAccounts.passwordProblem(next1, confirm, current);
    if (problem) errors.password = problem;
    if (Object.keys(errors).length) return res.status(422).render('admin/password', passwordView(req, { errors }));
    await queries.run('app-user-password-self', [req.user.user_id, await hashPassword(next1)]);
    // A fresh session id once the password changes, so an old session cookie cannot outlive the old password.
    const keep = { userId: req.session.userId, csrf: req.session.csrf };
    return req.session.regenerate((regenErr) => {
      if (regenErr) return next(regenErr);
      Object.assign(req.session, keep, { mfaPassed: true });
      setFlash(req, 'ok', 'Your password is changed.');
      return req.session.save((saveErr) => (saveErr ? next(saveErr) : res.redirect(homeFor(req.user.role))));
    });
  } catch (err) {
    return next(err);
  }
});

// Updates and results (CMS), editor and admin
// Each item has numbered versions. Saving always creates a new draft; the public site changes only when a draft is published,
// which archives the live version in the same transaction so an item never has two live versions.

const CONTENT_TYPES = [
  { code: 'story', label: 'Story' },
  { code: 'page', label: 'Page' },
  { code: 'business_profile', label: 'Business profile' },
  { code: 'block', label: 'Block (part of a page, not shown on its own)' },
];
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const BODY_MAX = 6000; // the app-wide form limit is 10 KB (app.js), so a body must fit under it

// Test accounts have no app_user row to record as author or publisher.
const refuseTestTo = (backTo, what) => (req, res, next) => {
  if (!req.user.isTest) return next();
  setFlash(req, 'error', `Test accounts can look around but cannot ${what}. Sign in with a real staff account to do that.`);
  return res.redirect(backTo(req));
};

// Title and body checks shared by create and save-draft.
function readVersionFields(body) {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const text = typeof body.body === 'string' ? body.body.replace(/\r\n/g, '\n').trim() : '';
  const errors = {};
  if (!title) errors.title = 'Enter a title.';
  else if (title.length > 200) errors.title = 'Keep the title under 200 characters.';
  if (!text) errors.body = 'Write the text.';
  else if (text.length > BODY_MAX) errors.body = `Keep the text under ${BODY_MAX} characters.`;
  return { title, text, errors };
}

router.get('/admin/updates', requireRole(ACCESS.content), async (req, res, next) => {
  const view = { layout: 'layouts/admin', title: 'Updates and results', flash: takeFlash(req) };
  try {
    const showArchived = req.query.view === 'archived';
    const all = await queries.run('app-content-list');
    const archivedCount = all.filter((i) => i.archived_at).length;
    res.render('admin/updates', { ...view, items: all.filter((i) => Boolean(i.archived_at) === showArchived), types: CONTENT_TYPES, showArchived, archivedCount });
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    res.render('admin/updates', { ...view, items: [], types: CONTENT_TYPES, showArchived: false, archivedCount: 0, dbDown: DB_DOWN_MESSAGE });
  }
});

async function loadNewForm(values, errors, status) {
  const [stories, projects] = await Promise.all([queries.run('app-content-story-entries'), queries.run('app-content-projects')]);
  return { layout: 'layouts/admin', title: 'New item', types: CONTENT_TYPES, stories, projects, values, errors, status };
}

router.get('/admin/updates/new', requireRole(ACCESS.content), async (req, res, next) => {
  try {
    const data = await loadNewForm({ content_type: 'story', slug: '', title: '', body: '', entry_id: '', project_id: '' }, {});
    res.render('admin/update-new', { ...data, flash: takeFlash(req) });
  } catch (err) { next(err); }
});

router.post('/admin/updates', requireRole(ACCESS.content), refuseTestTo(() => '/admin/updates', 'create items'), async (req, res, next) => {
  try {
    const raw = (k) => (typeof req.body[k] === 'string' ? req.body[k].trim() : '');
    const values = { content_type: raw('content_type'), slug: raw('slug'), title: raw('title'), body: raw('body'), entry_id: raw('entry_id'), project_id: raw('project_id') };
    const { title, text, errors } = readVersionFields(req.body);
    const stories = await queries.run('app-content-story-entries');
    const projects = await queries.run('app-content-projects');

    if (!CONTENT_TYPES.some((t) => t.code === values.content_type)) errors.content_type = 'Choose a type.';
    if (!values.slug) errors.slug = 'Enter a slug (the last part of the web address).';
    else if (values.slug.length < 3 || values.slug.length > 120 || !SLUG_PATTERN.test(values.slug)) errors.slug = 'Use 3 to 120 lowercase letters, numbers and single hyphens, for example water-at-home.';
    else if ((await queries.run('app-content-slug-taken', [values.slug])).length) errors.slug = 'That slug is already used by another item. Choose a different one.';
    let entryId = null;
    let projectId = null;
    if (values.content_type === 'story') {
      if (!isUuid(values.entry_id) || !stories.some((s) => s.entry_id === values.entry_id)) errors.entry_id = 'Choose the story entry this is about.';
      else entryId = values.entry_id;
    }
    if (values.content_type === 'business_profile') {
      const found = projects.find((p) => String(p.project_id) === values.project_id);
      if (!found) errors.project_id = 'Choose the business this profile describes.';
      else projectId = found.project_id;
    }

    if (Object.keys(errors).length) {
      return res.status(400).render('admin/update-new', { layout: 'layouts/admin', title: 'New item', types: CONTENT_TYPES, stories, projects, values, errors, flash: null });
    }
    let contentId;
    try {
      contentId = await queries.withTransaction(async (client) => {
        const { rows } = await queries.runOn(client, 'app-content-item-insert', [values.content_type, values.slug, projectId, entryId]);
        await queries.runOn(client, 'app-content-version-insert', [rows[0].content_id, 1, title, text, req.user.user_id]);
        return rows[0].content_id;
      });
    } catch (err) {
      if (err.code !== '23505') throw err; // two people took the slug at the same moment
      errors.slug = 'That slug is already used by another item. Choose a different one.';
      return res.status(400).render('admin/update-new', { layout: 'layouts/admin', title: 'New item', types: CONTENT_TYPES, stories, projects, values, errors, flash: null });
    }
    setFlash(req, 'ok', 'Item created as a draft. Review it, then publish when it is ready.');
    return res.redirect(`/admin/updates/${contentId}`);
  } catch (err) {
    return next(err);
  }
});

async function loadItem(req, res, next) {
  if (!ID_PATTERN.test(req.params.id) || Number(req.params.id) > INT_MAX) return next('route');
  try {
    const [item] = await queries.run('app-content-item', [Number(req.params.id)]);
    if (!item) return next('route');
    req.item = item;
    return next();
  } catch (err) {
    return next(err);
  }
}
const itemPath = (item) => `/admin/updates/${item.content_id}`;

router.get('/admin/updates/:id', requireRole(ACCESS.content), loadItem, async (req, res, next) => {
  try {
    const { item } = req;
    const versions = await queries.run('app-content-versions', [item.content_id]);
    const live = versions.find((v) => v.status === 'published') || null;
    const newest = versions[0];
    // A published story can still be hidden (it also needs an approved entry and consent), so check what visitors really see.
    const visible = live ? (await queries.run('app-public-content-one', [item.slug])).length > 0 : false;
    res.render('admin/update-edit', {
      layout: 'layouts/admin', title: newest.title || item.slug,
      item, versions, live, newest, visible, values: null, errors: {}, flash: takeFlash(req),
      canFeatureHomeStories: hasRole(req.user, ACCESS.homeStoryFeature),
    });
  } catch (err) { next(err); }
});

// Save an edit as a new draft; the live version is unchanged until Publish.
router.post('/admin/updates/:id', requireRole(ACCESS.content), refuseTestTo((req) => (ID_PATTERN.test(req.params.id) ? `/admin/updates/${req.params.id}` : '/admin/updates'), 'save changes'), loadItem, async (req, res, next) => {
  try {
    const { item } = req;
    if (item.archived_at) {
      setFlash(req, 'error', 'This item is archived. Restore it before editing.');
      return res.redirect(itemPath(item));
    }
    const { title, text, errors } = readVersionFields(req.body);
    if (Object.keys(errors).length) {
      const versions = await queries.run('app-content-versions', [item.content_id]);
      const live = versions.find((v) => v.status === 'published') || null;
      const visible = live ? (await queries.run('app-public-content-one', [item.slug])).length > 0 : false;
      return res.status(400).render('admin/update-edit', {
        layout: 'layouts/admin', title: versions[0].title || item.slug,
        item, versions, live, newest: versions[0], visible, values: { title, body: text }, errors, flash: null,
        canFeatureHomeStories: hasRole(req.user, ACCESS.homeStoryFeature),
      });
    }
    try {
      await queries.withTransaction(async (client) => {
        const { rows } = await queries.runOn(client, 'app-content-version-next', [item.content_id]);
        await queries.runOn(client, 'app-content-version-insert', [item.content_id, rows[0].next_no, title, text, req.user.user_id]);
      });
      setFlash(req, 'ok', 'Saved as a new draft. The public site has not changed; publish the draft to make it live.');
    } catch (err) {
      if (err.code !== '23505') throw err; // another editor saved the same version number at the same moment
      setFlash(req, 'error', 'Someone else saved this item at the same moment. Check the newest version below, then save again.');
    }
    return res.redirect(itemPath(item));
  } catch (err) {
    return next(err);
  }
});

// Feature/order a field-linked story for the homepage. Changing to an occupied
// position swaps the two stories; clearing the position removes it from the curated set.
router.post('/admin/updates/:id/home-feature', requireRole(ACCESS.homeStoryFeature), refuseTestTo((req) => (ID_PATTERN.test(req.params.id) ? `/admin/updates/${req.params.id}` : '/admin/updates'), 'change homepage story selection'), loadItem, async (req, res, next) => {
  try {
    if (req.item.content_type !== 'story') {
      setFlash(req, 'error', 'Only field-linked stories can be featured on the homepage.');
      return res.redirect(itemPath(req.item));
    }
    const order = typeof req.body.home_featured_order === 'string' ? req.body.home_featured_order : '';
    if (order !== '' && !/^[1-3]$/.test(order)) {
      setFlash(req, 'error', 'Choose no homepage position or a position from 1 to 3.');
      return res.redirect(itemPath(req.item));
    }
    await queries.withTransaction(async (client) => {
      await queries.runOn(client, 'app-content-home-feature-lock');
      const { rows: [state] } = await queries.runOn(client, 'app-content-home-feature-state', [req.item.content_id, order || null]);
      if (!state) throw new Error('Story is no longer available for homepage selection.');
      if (order !== '' && state.target_content_id) {
        await queries.runOn(client, 'app-content-home-feature-clear', [req.item.content_id]);
        await queries.runOn(client, 'app-content-home-feature-set', [state.target_content_id, state.home_featured_order == null ? null : state.home_featured_order]);
        await queries.runOn(client, 'app-content-home-feature-set', [req.item.content_id, Number(order)]);
      } else {
        await queries.runOn(client, order === '' ? 'app-content-home-feature-clear' : 'app-content-home-feature-set',
          order === '' ? [req.item.content_id] : [req.item.content_id, Number(order)]);
      }
      await queries.runOn(client, 'app-audit-insert', [
        req.user.user_id, 'home_story_order', 'content_item', String(req.item.content_id), `Homepage position ${order || 'automatic'}`,
      ]);
    });
    setFlash(req, 'ok', order ? `Saved as homepage story ${order}. An occupied position switches stories.` : 'Removed from the curated homepage stories.');
    return res.redirect(itemPath(req.item));
  } catch (err) {
    if (err.code === '23505') {
      setFlash(req, 'error', 'Another admin changed the homepage order. Refresh this story and try again.');
      return res.redirect(itemPath(req.item));
    }
    return next(err);
  }
});

// Public partner list (admin only). Hiding a partner preserves the row and its ordering for a later return.
const PARTNER_ID_PATTERN = /^[1-9][0-9]{0,8}$/;
function readPartnerFields(body) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const relationship = typeof body.relationship === 'string' ? body.relationship.trim() : '';
  const orderText = typeof body.sort_order === 'string' ? body.sort_order.trim() : '';
  const errors = {};
  if (!name) errors.name = 'Enter the partner name.';
  else if (name.length > 160) errors.name = 'Keep the name to 160 characters or fewer.';
  if (relationship.length > 180) errors.relationship = 'Keep the relationship to 180 characters or fewer.';
  const sortOrder = /^\d{1,4}$/.test(orderText) ? Number(orderText) : NaN;
  if (!Number.isInteger(sortOrder) || sortOrder < 1 || sortOrder > 9999) errors.sort_order = 'Choose a display position from 1 to 9999.';
  return { name, relationship: relationship || null, sortOrder, isPublic: body.is_public === 'on', errors };
}

router.get('/admin/partners', requireRole(ACCESS.partnerManagement), async (req, res, next) => {
  const view = { layout: 'layouts/admin', title: 'Public partners', flash: takeFlash(req) };
  try {
    return res.render('admin/partners', { ...view, partners: await queries.run('app-admin-partner-list'), values: { name: '', relationship: '', sort_order: '' }, errors: {} });
  } catch (err) {
    if (isDbDown(err)) return res.render('admin/partners', { ...view, partners: [], values: { name: '', relationship: '', sort_order: '' }, errors: {}, dbDown: DB_DOWN_MESSAGE });
    if (err.code === '42P01') return res.render('admin/partners', { ...view, partners: [], values: { name: '', relationship: '', sort_order: '' }, errors: {}, setupNeeded: true });
    return next(err);
  }
});

router.post('/admin/partners', requireRole(ACCESS.partnerManagement), refuseTestTo(() => '/admin/partners', 'change public partners'), async (req, res, next) => {
  const fields = readPartnerFields(req.body);
  const again = async (status, flash = null) => res.status(status).render('admin/partners', {
    layout: 'layouts/admin', title: 'Public partners', flash, partners: await queries.run('app-admin-partner-list'),
    values: { name: fields.name, relationship: fields.relationship || '', sort_order: typeof req.body.sort_order === 'string' ? req.body.sort_order : '' }, errors: fields.errors,
  });
  try {
    if (Object.keys(fields.errors).length) return await again(422);
    await queries.withTransaction(async (client) => {
      const { rows } = await queries.runOn(client, 'app-partner-insert', [fields.name, fields.relationship, fields.sortOrder, fields.isPublic]);
      await queries.runOn(client, 'app-audit-insert', [req.user.user_id, 'public_partner_add', 'public_partner', String(rows[0].partner_id), 'Partner added to public list']);
    });
    setFlash(req, 'ok', 'Partner saved.');
    return res.redirect('/admin/partners');
  } catch (err) {
    if (err.code === '23505') { fields.errors.name = 'A partner with that name already exists.'; return again(422).catch(next); }
    if (isDbDown(err)) { setFlash(req, 'error', DB_DOWN_MESSAGE); return res.redirect('/admin/partners'); }
    return next(err);
  }
});

router.post('/admin/partners/:id', requireRole(ACCESS.partnerManagement), refuseTestTo(() => '/admin/partners', 'change public partners'), async (req, res, next) => {
  if (!PARTNER_ID_PATTERN.test(req.params.id)) return next('route');
  const fields = readPartnerFields(req.body);
  try {
    if (Object.keys(fields.errors).length) {
      const partners = await queries.run('app-admin-partner-list');
      return res.status(422).render('admin/partners', {
        layout: 'layouts/admin', title: 'Public partners', flash: null, partners,
        values: { name: '', relationship: '', sort_order: '' }, errors: {}, invalidPartnerId: Number(req.params.id), invalidValues: fields,
      });
    }
    await queries.withTransaction(async (client) => {
      const { rows } = await queries.runOn(client, 'app-partner-update', [req.params.id, fields.name, fields.relationship, fields.sortOrder, fields.isPublic]);
      if (!rows.length) throw Object.assign(new Error('partner not found'), { code: 'PARTNER_NOT_FOUND' });
      await queries.runOn(client, 'app-audit-insert', [req.user.user_id, 'public_partner_edit', 'public_partner', String(req.params.id), 'Partner details updated']);
    });
    setFlash(req, 'ok', 'Partner details saved.');
    return res.redirect('/admin/partners');
  } catch (err) {
    if (err.code === 'PARTNER_NOT_FOUND') { setFlash(req, 'error', 'That partner is no longer on the list. Refresh and try again.'); return res.redirect('/admin/partners'); }
    if (err.code === '23505') { setFlash(req, 'error', 'A partner with that name already exists.'); return res.redirect('/admin/partners'); }
    if (isDbDown(err)) { setFlash(req, 'error', DB_DOWN_MESSAGE); return res.redirect('/admin/partners'); }
    return next(err);
  }
});

// Delete a partner for good (admin only, after a confirmation page). Hiding is the reversible option.
router.get('/admin/partners/:id/delete', requireRole(ACCESS.partnerManagement), async (req, res, next) => {
  if (!PARTNER_ID_PATTERN.test(req.params.id)) return next('route');
  try {
    const [partner] = await queries.run('app-partner-one', [req.params.id]);
    if (!partner) {
      setFlash(req, 'error', 'That partner is no longer on the list.');
      return res.redirect('/admin/partners');
    }
    return res.render('admin/partner-delete', { layout: 'layouts/admin', title: `Delete ${partner.name}`, partner });
  } catch (err) { return next(err); }
});

router.post('/admin/partners/:id/delete', requireRole(ACCESS.partnerManagement), refuseTestTo(() => '/admin/partners', 'delete a public partner'), async (req, res, next) => {
  if (!PARTNER_ID_PATTERN.test(req.params.id)) return next('route');
  try {
    if (req.body.confirm !== 'yes') {
      setFlash(req, 'error', 'Confirm the delete on the confirmation page. Nothing was deleted.');
      return res.redirect(`/admin/partners/${req.params.id}/delete`);
    }
    const deleted = await queries.withTransaction(async (client) => {
      const { rows } = await queries.runOn(client, 'app-partner-delete', [req.params.id]);
      if (rows.length) await queries.runOn(client, 'app-audit-insert', [req.user.user_id, 'public_partner_delete', 'public_partner', String(req.params.id), 'Partner deleted from public list']);
      return rows.length > 0;
    });
    setFlash(req, deleted ? 'ok' : 'error', deleted ? 'Partner deleted.' : 'That partner was already gone. Nothing was changed.');
    return res.redirect('/admin/partners');
  } catch (err) { return next(err); }
});

// Publish a draft: archive the live version and make this one live, in one transaction.
router.post('/admin/updates/:id/publish', requireRole(ACCESS.content), refuseTestTo((req) => (ID_PATTERN.test(req.params.id) ? `/admin/updates/${req.params.id}` : '/admin/updates'), 'publish'), loadItem, async (req, res, next) => {
  try {
    const { item } = req;
    if (item.archived_at) {
      setFlash(req, 'error', 'This item is archived. Restore it before publishing.');
      return res.redirect(itemPath(item));
    }
    const versionId = typeof req.body.version_id === 'string' && /^[1-9]\d{0,17}$/.test(req.body.version_id) ? req.body.version_id : null;
    if (!versionId) {
      setFlash(req, 'error', 'Choose a draft to publish.');
      return res.redirect(itemPath(item));
    }
    try {
      await queries.withTransaction(async (client) => {
        await queries.runOn(client, 'app-content-archive-live', [item.content_id]);
        const { rows } = await queries.runOn(client, 'app-content-publish', [versionId, item.content_id, req.user.user_id]);
        if (!rows.length) throw Object.assign(new Error('not a draft'), { code: 'NOT_A_DRAFT' }); // rolls the archive back too
      });
      setFlash(req, 'ok', 'Published. The earlier live version is kept in the history as archived.');
    } catch (err) {
      if (err.code !== 'NOT_A_DRAFT') throw err;
      setFlash(req, 'error', 'That version is not a draft of this item (it may already be published). Nothing was changed.');
    }
    return res.redirect(itemPath(item));
  } catch (err) {
    return next(err);
  }
});

// Take the live version off the public site (kept in history as archived).
router.post('/admin/updates/:id/unpublish', requireRole(ACCESS.content), refuseTestTo((req) => (ID_PATTERN.test(req.params.id) ? `/admin/updates/${req.params.id}` : '/admin/updates'), 'unpublish'), loadItem, async (req, res, next) => {
  try {
    const { item } = req;
    const rows = await queries.run('app-content-unpublish', [item.content_id]);
    setFlash(req, rows.length ? 'ok' : 'error', rows.length ? 'Taken off the public site. The text is kept in the history.' : 'Nothing was live, so nothing changed.');
    return res.redirect(itemPath(item));
  } catch (err) {
    return next(err);
  }
});

// Archive: take the item off the public site and move it out of the main list. Nothing is lost; Restore brings it back.
const backToItem = (req) => (ID_PATTERN.test(req.params.id) ? `/admin/updates/${req.params.id}` : '/admin/updates');
router.post('/admin/updates/:id/archive', requireRole(ACCESS.content), refuseTestTo(backToItem, 'archive'), loadItem, async (req, res, next) => {
  try {
    const { item } = req;
    const moved = await queries.withTransaction(async (client) => {
      await queries.runOn(client, 'app-content-unpublish', [item.content_id]);
      const { rows } = await queries.runOn(client, 'app-content-archive', [item.content_id]);
      if (rows.length) await queries.runOn(client, 'app-audit-insert', [req.user.user_id, 'content_archive', 'content_item', String(item.content_id), `Archived ${item.slug}`]);
      return rows.length > 0;
    });
    setFlash(req, moved ? 'ok' : 'error', moved ? 'Archived. It is off the public site and in the Archive list; restore it or delete it from there.' : 'This item was already archived. Nothing was changed.');
    return res.redirect(moved ? '/admin/updates' : itemPath(item));
  } catch (err) {
    return next(err);
  }
});

router.post('/admin/updates/:id/restore', requireRole(ACCESS.content), refuseTestTo(backToItem, 'restore'), loadItem, async (req, res, next) => {
  try {
    const { item } = req;
    const rows = await queries.run('app-content-restore', [item.content_id]);
    if (rows.length) await queries.run('app-audit-insert', [req.user.user_id, 'content_restore', 'content_item', String(item.content_id), `Restored ${item.slug}`]);
    setFlash(req, rows.length ? 'ok' : 'error', rows.length ? 'Restored to the main list. It is still off the public site; publish a draft to make it live.' : 'This item is not archived. Nothing was changed.');
    return res.redirect(itemPath(item));
  } catch (err) {
    return next(err);
  }
});

// Permanent delete (admin only), and only from the archive. Two steps: a confirm page, then a CSRF POST.
router.get('/admin/updates/:id/delete', requireRole(ACCESS.contentDelete), loadItem, async (req, res, next) => {
  try {
    const { item } = req;
    if (!item.archived_at) {
      setFlash(req, 'error', 'Only an archived item can be deleted. Archive it first.');
      return res.redirect(itemPath(item));
    }
    const versions = await queries.run('app-content-versions', [item.content_id]);
    res.render('admin/update-delete', { layout: 'layouts/admin', title: `Delete ${versions[0].title || item.slug}`, item, versions, flash: takeFlash(req) });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/updates/:id/delete', requireRole(ACCESS.contentDelete), refuseTestTo(backToItem, 'delete'), loadItem, async (req, res, next) => {
  try {
    const { item } = req;
    if (req.body.confirm !== 'yes') {
      setFlash(req, 'error', 'Confirm the delete on the confirmation page. Nothing was deleted.');
      return res.redirect(`${itemPath(item)}/delete`);
    }
    const deleted = await queries.withTransaction(async (client) => {
      const { rows } = await queries.runOn(client, 'app-content-delete', [item.content_id]);
      if (rows.length) await queries.runOn(client, 'app-audit-insert', [req.user.user_id, 'content_delete', 'content_item', String(item.content_id), `Deleted ${item.slug}`]);
      return rows.length > 0;
    });
    setFlash(req, deleted ? 'ok' : 'error', deleted ? 'Deleted for good.' : 'Only an archived item can be deleted, and this one is not archived. Nothing was changed.');
    return res.redirect(deleted ? '/admin/updates?view=archived' : itemPath(item));
  } catch (err) {
    return next(err);
  }
});

// Photos and consent (editor and admin)
// Lists recorded consents. Withdrawing one removes that person's photos and stories from the public site; rows are never deleted.
router.get('/admin/photos', requireRole(ACCESS.photosConsent), async (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  const view = { layout: 'layouts/admin', title: 'Photos and consent', flash: takeFlash(req) };
  if (req.user.isTest) return res.render('admin/photos', { ...view, consents: [], publicPhotoCount: 0 });
  try {
    const [consents, publicPhotos] = await Promise.all([queries.run('app-consent-list'), queries.run('q04')]);
    res.render('admin/photos', { ...view, consents, publicPhotoCount: publicPhotos.length });
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    res.render('admin/photos', { ...view, consents: [], publicPhotoCount: 0, dbDown: DB_DOWN_MESSAGE });
  }
});

router.post('/admin/photos/:id/withdraw', requireRole(ACCESS.photosConsent), refuseTestTo(() => '/admin/photos', 'withdraw consent'), async (req, res, next) => {
  try {
    const id = req.params.id;
    const note = typeof req.body.withdrawal_note === 'string' ? req.body.withdrawal_note.trim() : '';
    if (!isUuid(id)) { setFlash(req, 'error', 'That consent could not be found.'); return res.redirect('/admin/photos'); }
    if (note.length < 5 || note.length > 300) {
      setFlash(req, 'error', 'To withdraw consent, write a short note (5 to 300 characters) saying why and who asked.');
      return res.redirect(`/admin/photos#consent-${id}`);
    }
    const [consent] = await queries.run('app-consent-one', [id]);
    if (!consent) { setFlash(req, 'error', 'That consent could not be found.'); return res.redirect('/admin/photos'); }
    if (consent.withdrawn_at) { setFlash(req, 'error', 'That consent was already withdrawn. Nothing was changed.'); return res.redirect('/admin/photos'); }
    await queries.withTransaction(async (client) => {
      // Withdraw consent and write the audit row in one transaction.
      const result = await queries.runOn(client, 'q12', [id, req.user.user_id, note]);
      if (result.rowCount !== 1) return;
      await queries.runOn(client, 'app-audit-insert', [req.user.user_id, 'withdraw_consent', 'consent', id, 'Consent withdrawn']);
    });
    setFlash(req, 'ok', `Consent withdrawn for ${consent.person_name}. Their photos and any story about them are off the public site now.`);
    return res.redirect('/admin/photos');
  } catch (err) {
    return next(err);
  }
});

// Lite CRM (editor and admin): one row per account (partner, donor or anyone who sent an inquiry).
// Same rules as Inquiries: GET filters that drop bad values, POSTs that are CSRF-checked, refused for test accounts, and redirect afterwards.

router.get('/admin/crm', requireRole(ACCESS.crm), async (req, res, next) => {
  const filters = {
    type: readFilter(req.query.type, SMALLINT_MAX),
    status: readFilter(req.query.status, SMALLINT_MAX),
    owner: readFilter(req.query.owner, INT_MAX),
    pillar: readFilter(req.query.pillar, SMALLINT_MAX),
  };
  const ignored = Object.entries(filters).filter(([, f]) => f.bad).map(([name]) => name);
  const view = { layout: 'layouts/admin', title: 'Lite CRM', flash: takeFlash(req), ignored, canExport: hasRole(req.user, ACCESS.crmExport) };
  try {
    const [rows, overdueRows, types, statuses, owners, pillars] = await Promise.all([
      // Filters in order: type, status, owner, pillar (NULL means any).
      queries.run('app-crm-list', [filters.type.value, filters.status.value, filters.owner.value, filters.pillar.value]),
      queries.run('q08'), // Q8: inquiries with no staff reply after 5 business days
      queries.run('app-inquiry-types'),
      queries.run('app-crm-statuses'),
      queries.run('app-staff-owners'),
      queries.run('app-focus-areas'),
    ]);
    // An account is flagged when any of its inquiries is in the 5-day overdue list.
    const overdue = new Set(overdueRows.map((r) => r.inquiry_id));
    const accounts = rows.map((r) => ({ ...r, overdueCount: r.inquiry_ids.filter((id) => overdue.has(id)).length }));
    res.render('admin/crm', {
      ...view,
      accounts,
      flaggedShown: accounts.filter((a) => a.overdueCount > 0).length,
      options: { types, statuses, owners, pillars },
      selected: { type: filters.type.value, status: filters.status.value, owner: filters.owner.value, pillar: filters.pillar.value },
    });
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    res.render('admin/crm', {
      ...view, dbDown: DB_DOWN_MESSAGE, accounts: [], flaggedShown: 0,
      options: { types: [], statuses: [], owners: [], pillars: [] }, selected: {},
    });
  }
});

// Test accounts can read the CRM but not change it (no app_user row to record the change).
function refuseTestCrmWrite(req, res, next) {
  if (!req.user.isTest) return next();
  setFlash(req, 'error', 'Test accounts can look around but cannot change CRM accounts. Sign in with a real staff account to do that.');
  return res.redirect(ID_PATTERN.test(req.params.id) ? `/admin/crm/${req.params.id}` : '/admin/crm');
}

// Load the account named in the address; a bad or unknown id is a 404.
async function loadAccount(req, res, next) {
  if (!ID_PATTERN.test(req.params.id) || Number(req.params.id) > INT_MAX) return next('route');
  try {
    const [account] = await queries.run('app-crm-account', [Number(req.params.id)]);
    if (!account) return next('route');
    req.account = account;
    return next();
  } catch (err) {
    return next(err);
  }
}

const accountPath = (account) => `/admin/crm/${account.account_id}`;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const text = (v) => (typeof v === 'string' ? v.trim() : '');

router.get('/admin/crm/:id', requireRole(ACCESS.crm), loadAccount, async (req, res, next) => {
  try {
    const { account } = req;
    const [contacts, inquiries, notes, statuses, owners, overdueRows, types, countries] = await Promise.all([
      queries.run('app-crm-contacts', [account.account_id]),
      queries.run('app-crm-inquiries', [account.account_id]),
      queries.run('app-inquiry-notes', [account.account_id]),
      queries.run('app-crm-statuses'),
      queries.run('app-staff-owners'),
      queries.run('q08'),
      queries.run('app-inquiry-types'),
      queries.run('app-countries'),
    ]);
    const overdue = new Set(overdueRows.map((r) => r.inquiry_id));
    res.render('admin/crm-account', {
      layout: 'layouts/admin', title: account.name,
      account, contacts, notes, statuses, owners, types, countries, flash: takeFlash(req),
      inquiries: inquiries.map((i) => ({ ...i, overdue: overdue.has(i.inquiry_id) })),
      country: contacts[0] ? contacts[0].country_code : 'SB', // the primary contact's country is the account's
      canDelete: hasRole(req.user, ACCESS.crmDelete),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/crm/:id/status', requireRole(ACCESS.crm), refuseTestCrmWrite, loadAccount, async (req, res, next) => {
  try {
    const flash = await changeStatus(req, { ...req.account }, req.body.crm_status_id);
    setFlash(req, flash.kind, flash.message);
    return res.redirect(accountPath(req.account));
  } catch (err) {
    return next(err);
  }
});

router.post('/admin/crm/:id/owner', requireRole(ACCESS.crm), refuseTestCrmWrite, loadAccount, async (req, res, next) => {
  try {
    const flash = await changeOwner(req, { ...req.account }, req.body.owner_user_id);
    setFlash(req, flash.kind, flash.message);
    return res.redirect(accountPath(req.account));
  } catch (err) {
    return next(err);
  }
});

router.post('/admin/crm/:id/note', requireRole(ACCESS.crm), refuseTestCrmWrite, loadAccount, async (req, res, next) => {
  try {
    const flash = await addNote(req, { ...req.account }, null, req.body.body);
    setFlash(req, flash.kind, flash.message);
    return res.redirect(accountPath(req.account));
  } catch (err) {
    return next(err);
  }
});

// Add another contact to the account. Emails are matched ignoring capital letters, and the database keeps one
// contact per email, so a repeat (here or on another account) is refused with a plain message.
router.post('/admin/crm/:id/contact', requireRole(ACCESS.crm), refuseTestCrmWrite, loadAccount, async (req, res, next) => {
  try {
    const { account } = req;
    const name = text(req.body.full_name);
    const email = text(req.body.email);
    const phone = text(req.body.phone);
    const role = text(req.body.job_title);
    let error = null;
    if (name.length < 1 || name.length > 120) error = 'Enter the contact\'s name (up to 120 characters).';
    else if (email.length > 254 || !EMAIL_PATTERN.test(email)) error = 'Enter an email address like name@example.com.';
    else if (phone.length > 40) error = 'The phone number can be up to 40 characters.';
    else if (role.length > 100) error = 'The role can be up to 100 characters.';
    if (!error) {
      const [existing] = await queries.run('app-contact-by-email', [email]);
      if (existing && existing.account_id === account.account_id) error = `${email} is already a contact on this account, so it was not added.`;
      else if (existing) error = `${email} is already a contact on a different CRM account, so it was not added. Each email belongs to one account.`;
    }
    if (error) {
      setFlash(req, 'error', error);
      return res.redirect(accountPath(account));
    }
    try {
      await queries.withTransaction(async (client) => {
        const { rows: [contact] } = await queries.runOn(client, 'app-crm-contact-insert', [account.account_id, name, email, phone || null, role || null]);
        await queries.runOn(client, 'app-audit-insert', [req.user.user_id, 'crm_contact_add', 'crm_account', String(account.account_id), `Contact ${contact.contact_id} added`]);
      });
      setFlash(req, 'ok', `${name} added as a contact on ${account.name}.`);
    } catch (err) {
      // Two people adding the same email at once: the unique index on lower(email) refuses the second.
      if (err.code !== '23505') throw err;
      setFlash(req, 'error', `${email} is already a contact, so it was not added.`);
    }
    return res.redirect(accountPath(account));
  } catch (err) {
    return next(err);
  }
});

// Edit the account's details. Country is kept on the primary contact, so it is saved there.
router.post('/admin/crm/:id/edit', requireRole(ACCESS.crm), refuseTestCrmWrite, loadAccount, async (req, res, next) => {
  try {
    const { account } = req;
    const name = text(req.body.name);
    const isOrg = req.body.is_organization === 'yes' ? true : req.body.is_organization === 'no' ? false : null;
    const typeId = readFilter(req.body.account_type_id, SMALLINT_MAX).value;
    const country = text(req.body.country_code);
    const [types, countries, contacts] = await Promise.all([queries.run('app-inquiry-types'), queries.run('app-countries'), queries.run('app-crm-contacts', [account.account_id])]);
    const type = types.find((t) => t.inquiry_type_id === typeId);
    let error = null;
    if (name.length < 1 || name.length > 160) error = 'Enter an account name of 1 to 160 characters.';
    else if (isOrg === null) error = 'Choose organization or individual.';
    else if (!type) error = 'Choose one of the listed account types.';
    else if (!countries.some((c) => c.country_code === country)) error = 'Choose one of the listed countries.';
    if (error) {
      setFlash(req, 'error', error);
      return res.redirect(accountPath(account));
    }
    const oldCountry = contacts[0] ? contacts[0].country_code : null;
    const changed = [];
    if (name !== account.name) changed.push('name');
    if (isOrg !== account.is_organization) changed.push('organization');
    if (type.inquiry_type_id !== account.account_type_id) changed.push('type');
    if (country !== oldCountry) changed.push('country');
    if (!changed.length) {
      setFlash(req, 'ok', 'Nothing was different, so nothing was changed.');
      return res.redirect(accountPath(account));
    }
    await queries.withTransaction(async (client) => {
      await queries.runOn(client, 'app-crm-account-update', [account.account_id, name, isOrg, type.inquiry_type_id]);
      if (changed.includes('country')) await queries.runOn(client, 'app-crm-country-update', [account.account_id, country]);
      await queries.runOn(client, 'app-audit-insert', [req.user.user_id, 'crm_account_edit', 'crm_account', String(account.account_id), `Changed ${changed.join(', ')}`]);
    });
    setFlash(req, 'ok', `Account details saved (${changed.join(', ')}).`);
    return res.redirect(accountPath(account));
  } catch (err) {
    return next(err);
  }
});

// Delete an account (admin only). Two steps: a confirm page, then a CSRF POST. An account with inquiries is never deleted
// (delete the inquiries first), so none is lost by accident; its contacts and notes are removed with it (the confirm page says how many).
router.get('/admin/crm/:id/delete', requireRole(ACCESS.crmDelete), loadAccount, async (req, res, next) => {
  try {
    const [counts] = await queries.run('app-crm-delete-counts', [req.account.account_id]);
    res.render('admin/crm-delete', { layout: 'layouts/admin', title: `Delete ${req.account.name}`, account: req.account, counts, flash: takeFlash(req) });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/crm/:id/delete', requireRole(ACCESS.crmDelete), refuseTestCrmWrite, loadAccount, async (req, res, next) => {
  try {
    const { account } = req;
    if (req.body.confirm !== 'yes') {
      setFlash(req, 'error', 'Confirm the delete on the confirmation page. Nothing was deleted.');
      return res.redirect(`${accountPath(account)}/delete`);
    }
    let refused = false;
    try {
      await queries.withTransaction(async (client) => {
        // Count again inside the transaction, so an inquiry that arrived since the confirm page still blocks the delete.
        const { rows: [counts] } = await queries.runOn(client, 'app-crm-delete-counts', [account.account_id]);
        if (counts.inquiries > 0) { refused = true; return; }
        await queries.runOn(client, 'app-crm-contacts-delete', [account.account_id]);
        await queries.runOn(client, 'app-crm-account-delete', [account.account_id]);
        await queries.runOn(client, 'app-audit-insert', [req.user.user_id, 'crm_account_delete', 'crm_account', String(account.account_id),
          `Deleted account ${account.name} (${counts.contacts} contacts, ${counts.notes} notes)`.slice(0, 500)]);
      });
    } catch (err) {
      // A foreign key still points at one of its rows (for example a logged email): refuse rather than force it.
      if (err.code !== '23503') throw err;
      refused = true;
    }
    if (refused) {
      setFlash(req, 'error', `${account.name} was not deleted: it still has inquiries or other records linked to it. Nothing was changed.`);
      return res.redirect(`${accountPath(account)}/delete`);
    }
    setFlash(req, 'ok', `${account.name} was deleted.`);
    return res.redirect('/admin/crm');
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
