// Public site routes. Home is one long scroll (design overhaul 2026-12-01); Get involved
// and Contact are real pages; the inquiry form saves to the Lite CRM. Other pages from
// the brief (About, Our work, Businesses, Accountability, Impact map, Privacy) render a
// titled "Coming soon" page so a typed URL still works; Home covers About, Our work and
// Accountability as sections.
const crypto = require('crypto');
const express = require('express');
const queries = require('../db');
const config = require('../config');
const { sendEmail } = require('../integrations/mail');
const { inquiryLimiter, honeypot } = require('../middleware/rateLimit');
const { readInquiry, ORG_REQUIRED, GIVING_TYPES, UNIVERSITY_TYPES } = require('../inquiry');
const content = require('../content');
const { isDbDown, DB_DOWN_MESSAGE } = require('../dbDown');
const { isUuid } = require('../fieldEntry');
const { sendPhoto } = require('../fieldPhoto');

// The contact page with no database: named contacts and dropdowns come from it, so the
// page shows the office details and a note in place of the form (503: try again later).
const EMPTY_LOOKUPS = { types: [], countries: [], areas: [], supports: [], ranges: [], contacts: [] };

const router = express.Router();

// Format for people, not machines: "1,234" and "15 November 2026". Dates arrive as
// 'YYYY-MM-DD' strings (see integrations/db.js), so they are formatted in UTC to
// avoid a time-zone shift.
const numberFormat = new Intl.NumberFormat('en');
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const formatDate = (iso) => (iso ? dateFormat.format(new Date(`${iso}T00:00:00Z`)) : null);

// The gallery and direct image requests use the same publication rules. Check
// again after reading the private file in case consent changed during storage I/O.
router.get('/field-photos/:id.jpg', async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  try {
    const id = req.params.id;
    const [photo] = isUuid(id) ? await queries.run('app-public-field-photos', [id]) : [];
    return await sendPhoto(res, photo, 'no-store', async () =>
      (await queries.run('app-public-field-photos', [id])).length > 0);
  } catch (err) {
    return next(err);
  }
});

// Home. Headline results come from Q1 (approved field entries + client baseline),
// never from typed-in numbers, so the page can only show what the records support.
router.get('/', async (req, res) => {
  let results = [];
  let areaRows = [];
  let programRows = [];
  let fieldPhotos = [];
  let resultsError = false;

  try {
    [results, areaRows, programRows, fieldPhotos] = await Promise.all([
      queries.run('q01'),
      queries.run('app-focus-areas'),
      queries.run('app-programs'),
      queries.run('app-public-field-photos', [null]).catch((err) => {
        console.error('[home] could not load field photos:', err.message);
        return [];
      }),
    ]);
    results = results.map((r) => ({
      label: r.headline_label,
      value: numberFormat.format(Number(r.value)),
      asOfIso: r.as_of_date,
    }));
  } catch (err) {
    // A database hiccup should not take the whole Home page down. Show the page
    // with an honest "unavailable" note and log the cause for staff.
    console.error('[home] could not load results:', err.message);
    resultsError = true;
    results = [];
  }

  // One focus area = database row (name, summary, programs) + client copy and photos
  // (src/content.js) + its own headline figures picked out of Q1 by label.
  const focusAreas = areaRows.map((a) => {
    const extra = content.focusAreas[a.slug] || { body: [], figures: [], photos: [] };
    const groupPhotos = content.photoGroups.filter((g) => g.target === a.slug).flatMap((g) => [g.cover, ...g.more]);
    const gallery = [...new Set([...extra.photos, ...groupPhotos])].filter((p) => !extra.beforeAfter || (p !== extra.beforeAfter.before && p !== extra.beforeAfter.after));
    const figures = (extra.figures || []).map((label) => results.find((r) => r.label === label)).filter(Boolean);
    return {
      ...a,
      ...extra,
      blurb: extra.blurb || a.summary,
      cover: extra.photos[0],
      programs: programRows.filter((p) => p.focus_area_id === a.focus_area_id),
      figures,
      figure: figures[0],
      gallery,
    };
  }).filter((a) => a.cover);

  // "See the work" groups say how many photos of their own kind they lead to.
  const photoGroups = content.photoGroups.map((g) => ({ ...g, count: g.more.length + 1 }));

  // One page-level "as of" date: the newest date behind any figure shown. ISO
  // 'YYYY-MM-DD' strings sort correctly as plain text.
  const newestIso = results.map((r) => r.asOfIso).filter(Boolean).sort().pop();

  res.set('Cache-Control', 'no-store');
  res.render('public/home', {
    title: null, // Home uses the site name alone as its <title>
    results,
    resultsError,
    focusAreas,
    photoGroups,
    fieldPhotos,
    photos: content.photos,
    paths: content.paths,
    asOf: formatDate(newestIso),
    asOfIso: newestIso,
  });
});

// Get involved: the three paths (donors, universities, businesses), each ending at the
// inquiry form with the type already chosen, plus the university project board.
router.get('/get-involved', (req, res) => {
  res.render('public/get-involved', {
    title: 'Get involved',
    paths: content.paths,
    projectBoard: content.projectBoard,
    photos: content.photos,
  });
});

// ---------- Contact: named contacts + the inquiry form ----------

async function loadInquiryLookups() {
  const [types, countries, areas, supports, ranges, people] = await Promise.all([
    queries.run('app-inquiry-types'),
    queries.run('app-countries'),
    queries.run('app-focus-areas'),
    queries.run('app-support-types'),
    queries.run('app-giving-ranges'),
    queries.run('app-contact-people'),
  ]);
  // One card per person, listing every inquiry type they answer.
  const contacts = [];
  for (const row of people) {
    let person = contacts.find((c) => c.user_id === row.user_id);
    if (!person) { person = { user_id: row.user_id, name: row.display_name, title: row.public_title, answers: [] }; contacts.push(person); }
    person.answers.push(row.answers);
  }
  return { types, countries, areas, supports, ranges, contacts };
}

// Where the visitor came from, kept with the inquiry (brief: "Source page, captured
// automatically"). Only a path on this site is kept, never another site's address.
function sourcePath(req) {
  try {
    const ref = new URL(req.get('referer') || '', `${req.protocol}://${req.get('host')}`);
    if (ref.host === req.get('host') && ref.pathname !== '/contact') return (ref.pathname + ref.search).slice(0, 200);
  } catch { /* no or bad referer */ }
  return req.originalUrl.slice(0, 200);
}

const contactView = (lookups, overrides) => ({
  title: 'Contact us',
  ...lookups,
  rules: { org: ORG_REQUIRED, giving: GIVING_TYPES, university: UNIVERSITY_TYPES },
  photos: content.photos,
  values: {},
  errors: {},
  ...overrides,
});

router.get('/contact', async (req, res, next) => {
  try {
    const lookups = await loadInquiryLookups();
    // ?type=donor (from a Get involved path) pre-fills the inquiry type (brief).
    const chosen = lookups.types.find((t) => t.code === req.query.type);
    res.render('public/contact', contactView(lookups, {
      values: { inquiry_type_id: chosen ? chosen.inquiry_type_id : '', source_page: sourcePath(req), country_code: '' },
    }));
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    res.status(503).render('public/contact', contactView(EMPTY_LOOKUPS, { dbDown: DB_DOWN_MESSAGE }));
  }
});

// Inquiry form submission. Order matters: the rate limit runs first (cheapest refusal),
// the CSRF token is already checked app-wide in app.js, then the honeypot drops bot
// posts. The save is one transaction, so a half-saved inquiry can never exist.
router.post('/contact', inquiryLimiter, honeypot('website'), async (req, res, next) => {
  let lookups;
  try {
    lookups = await loadInquiryLookups();
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    return res.status(503).render('public/contact', contactView(EMPTY_LOOKUPS, { dbDown: DB_DOWN_MESSAGE }));
  }

  const { values, errors } = readInquiry(req.body, lookups);
  if (Object.keys(errors).length) {
    return res.status(400).render('public/contact', contactView(lookups, { values, errors }));
  }

  // The sender's IP is stored only as a keyed hash (inquiry.ip_hash), enough to spot
  // repeated spam from one address without keeping the address itself.
  const ipHash = crypto.createHmac('sha256', config.sessionSecret).update(String(req.ip)).digest('hex');
  const now = new Date();

  let inquiryId;
  try {
    inquiryId = await queries.withTransaction(async (client) => {
      // Repeat submitters match one contact by email (brief).
      const found = await queries.runOn(client, 'app-contact-by-email', [values.email]);
      let contactId;
      if (found.rows.length) {
        contactId = found.rows[0].contact_id;
        await queries.runOn(client, 'app-contact-refresh', [contactId, values.phone, values.newsletter ? now : null]);
      } else {
        const accountName = values.organization || values.full_name;
        const account = await queries.runOn(client, 'app-account-insert', [accountName, Boolean(values.organization), values.inquiry_type_id]);
        const contact = await queries.runOn(client, 'app-contact-insert', [
          account.rows[0].account_id, values.full_name, values.email, values.phone, values.job_title,
          values.country_code, values.region, values.newsletter ? now : null,
        ]);
        contactId = contact.rows[0].contact_id;
      }
      const inquiry = await queries.runOn(client, 'app-inquiry-insert', [
        contactId, values.inquiry_type_id, values.giving_range_id, values.university_program,
        values.message, values.source_page, ipHash,
      ]);
      const id = inquiry.rows[0].inquiry_id;
      for (const areaId of values.focus_area_ids) await queries.runOn(client, 'app-inquiry-focus-insert', [id, areaId]);
      for (const supportId of values.support_type_ids) await queries.runOn(client, 'app-inquiry-support-insert', [id, supportId]);
      return id;
    });
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    return res.status(503).render('public/contact', contactView(EMPTY_LOOKUPS, { dbDown: 'The database is not connected, so your message was not saved. Please try again later.' }));
  }

  // Who answers this kind of inquiry (inquiry_type.default_owner_user_id).
  const [owner] = await queries.run('app-inquiry-owner', [values.inquiry_type_id]).catch(() => []);

  // Auto-reply to the sender and a note to the owner (brief). Stubbed until Resend is
  // set up (USE_STUBS=true logs instead of sending). A mail failure never loses the
  // inquiry: it is already saved, and the 5-day flag (Q8) still catches it.
  try {
    await sendEmail({
      to: values.email,
      subject: 'We received your message - Solomon Rise & Care',
      text: `Hello ${values.full_name},\n\nThank you for contacting Solomon Rise & Care. ${owner && owner.display_name ? owner.display_name : 'A member of our team'} will reply within five business days.\n\nSolomon Rise & Care Association`,
    });
    if (owner && owner.email) {
      await sendEmail({
        to: owner.email,
        subject: `New ${owner.type_label.toLowerCase()} inquiry #${inquiryId}`,
        text: `A new inquiry from ${values.full_name} is waiting in the CRM (inquiry #${inquiryId}).`,
      });
    }
  } catch (err) {
    console.error('[contact] inquiry saved, email not sent:', err.message);
  }

  // Post/redirect/get: a reload of the thank-you page never sends the inquiry twice.
  req.session.inquiryThanks = { name: values.full_name, owner: owner ? owner.display_name : null, type: owner ? owner.type_label : null };
  return res.redirect(303, '/contact/thanks');
});

router.get('/contact/thanks', (req, res) => {
  const thanks = req.session.inquiryThanks;
  if (!thanks) return res.redirect('/contact');
  delete req.session.inquiryThanks;
  return res.render('public/thanks', { title: 'Message sent', thanks, paths: content.paths });
});

// ---------- Updates (published stories, pages and business profiles) ----------
// Reads app-public-content, not Q5 directly: Q5 lists every published version, including a
// story whose people have since withdrawn consent. This query applies the consent rules, so
// withdrawing consent removes the story from /updates and /updates/:slug at once. Drafts and
// archived versions are never selected. Text is shown escaped (views/public/update.ejs).
const TYPE_WORDS = { story: 'Story', page: 'Page', business_profile: 'Business' };

router.get('/updates', async (req, res, next) => {
  try {
    const items = await queries.run('app-public-content');
    res.render('public/updates', { title: 'Updates', items, typeWords: TYPE_WORDS });
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    res.status(503).render('public/updates', { title: 'Updates', items: [], typeWords: TYPE_WORDS, dbDown: true });
  }
});

router.get('/updates/:slug', async (req, res, next) => {
  // A slug is lowercase letters, numbers and hyphens (the admin form enforces it), so
  // anything else cannot exist and skips the database.
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(req.params.slug) || req.params.slug.length > 120) return next();
  try {
    const [item] = await queries.run('app-public-content-one', [req.params.slug]);
    if (!item) return next(); // not published, hidden by consent, or no such slug: the 404 page
    return res.render('public/update', { title: item.title, item, typeWords: TYPE_WORDS });
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    return res.status(503).render('error', { title: 'Try again soon', message: 'This update cannot load right now because the database is not connected. Try again in a few minutes.' });
  }
});

// ---------- Where the money goes ----------
// The same content as the Home section (org.oversight in src/content.js). No dollar
// amounts: SR&C has not given us real figures, and the sample rows in the database must
// never be shown as if they were. No donation or payment of any kind happens here.
router.get('/accountability', (req, res) => {
  res.render('public/accountability', { title: 'Where the money goes' });
});

router.get('/privacy', (req, res) => res.render('public/privacy', { title: 'Privacy' }));

// Placeholder pages. Each comment names the build step that owns the real page
// (see PROTOTYPE_HANDOFF.md section 7a and the Trello board).
const placeholders = [
  { path: '/about', title: 'About SR&C', intro: 'Who we are, our leadership, legal status and partners. For now, see the About section on the home page.' },
  { path: '/our-work', title: 'Our work', intro: 'Education, clean water and shelter, and job creation. For now, see Our work on the home page.' },
  { path: '/businesses', title: 'SR&C businesses', intro: 'The businesses SR&C runs to create local jobs: a cafe and shave-ice shop, and farming and gardens.' },
  // After the Musts are stable: Leaflet + OpenStreetMap from Q3, village-level points only. Should.
  { path: '/impact-map', title: 'Impact map', intro: 'Where SR&C works, shown at village level.' },
];

for (const page of placeholders) {
  router.get(page.path, (req, res) => res.render('public/coming-soon', page));
}

module.exports = router;
