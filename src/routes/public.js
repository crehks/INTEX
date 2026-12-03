// Public site routes. Home carries the work story; About and Get involved are distinct
// pages, and Contact stays grouped with Get involved. The inquiry form saves to the Lite
// CRM. Accountability is a section of About, with the old URL kept as a redirect.
const crypto = require('crypto');
const express = require('express');
const queries = require('../db');
const config = require('../config');
const { sendEmail } = require('../integrations/mail');
const { inquiryLimiter, honeypot } = require('../middleware/rateLimit');
const { readInquiry, ORG_REQUIRED, GIVING_TYPES, UNIVERSITY_TYPES } = require('../inquiry');
const content = require('../content');
const { isDbDown, DB_DOWN_MESSAGE } = require('../dbDown');

// The inquiry form's dropdowns depend on the database; office contact details do not.
const EMPTY_LOOKUPS = { types: [], countries: [], areas: [], supports: [], ranges: [] };

const router = express.Router();

// Format for people, not machines: "1,234" and "15 November 2026". Dates arrive as
// 'YYYY-MM-DD' strings (see integrations/db.js), so they are formatted in UTC to
// avoid a time-zone shift.
const numberFormat = new Intl.NumberFormat('en');
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const formatDate = (iso) => (iso ? dateFormat.format(new Date(`${iso}T00:00:00Z`)) : null);

// Home. Headline results come from Q1 (approved field entries + client baseline),
// never from typed-in numbers, so the page can only show what the records support.
router.get('/', async (req, res) => {
  let results = [];
  let areaRows = [];
  let programRows = [];
  let resultsError = false;
  let areasError = false;

  try {
    [results, areaRows, programRows] = await Promise.all([
      queries.run('q01'),
      queries.run('app-focus-areas'),
      queries.run('app-programs'),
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
    areasError = true;
    results = [];
  }

  // Keep all three client-confirmed focus areas visible when the database is down,
  // incomplete, or using a slug that has not been matched to the approved page copy.
  // Static names, descriptions and photos remain usable; database programs and
  // headline figures are layered in only when their rows are available.
  const databaseAreasBySlug = new Map(areaRows.map((area) => [area.slug, area]));
  areaRows = Object.entries(content.focusAreas).map(([slug, area]) => ({
    slug,
    name: area.name,
    summary: area.blurb,
    ...(databaseAreasBySlug.get(slug) || {}),
    slug,
  }));

  // One focus area = database row (name, summary, programs) + client copy and photos
  // (src/content.js) + its own headline figures picked out of Q1 by label.
  const focusAreas = areaRows.map((a) => {
    const extra = content.focusAreas[a.slug] || { body: [], figures: [], photos: [] };
    const gallery = [...new Set(extra.photos || [])].filter((p) => !extra.beforeAfter || (p !== extra.beforeAfter.before && p !== extra.beforeAfter.after));
    const figures = (extra.figures || []).map((label) => results.find((r) => r.label === label)).filter(Boolean);
    return {
      ...a,
      ...extra,
      blurb: extra.blurb || a.summary,
      cover: extra.cover || extra.photos[0],
      programs: programRows.filter((p) => p.focus_area_id === a.focus_area_id),
      figures,
      figure: figures[0],
      gallery,
    };
  }).filter((a) => a.cover);

  // One page-level "as of" date: the newest date behind any figure shown. ISO
  // 'YYYY-MM-DD' strings sort correctly as plain text.
  const newestIso = results.map((r) => r.asOfIso).filter(Boolean).sort().pop();

  res.render('public/home', {
    title: null, // Home uses the site name alone as its <title>
    results,
    resultsError,
    areasError,
    focusAreas,
    photos: content.photos,
    paths: content.paths,
    asOf: formatDate(newestIso),
    asOfIso: newestIso,
  });
});

// About: history, values, partners and accountability live together as the brief specifies.
router.get('/about', (req, res) => {
  res.render('public/about', { title: 'About SR&C', photos: content.photos, workSnapshots: content.organization.workSnapshots, communityPhoto: content.photos.communityBeach });
});

// Preserve old links to the accountability section while grouping it under About.
router.get('/accountability', (req, res) => res.redirect(301, '/about#accountability'));

// Get involved: the three paths, inquiry form and office contacts are grouped so
// visitors have one clear destination for taking the next step.
router.get('/get-involved', async (req, res, next) => {
  try {
    const lookups = await loadInquiryLookups();
    const chosen = lookups.types.find((t) => t.code === req.query.type);
    return res.render('public/get-involved', getInvolvedView(lookups, {
      values: { inquiry_type_id: chosen ? chosen.inquiry_type_id : '', source_page: sourcePath(req), country_code: '' },
    }));
  } catch (err) {
    if (!isDbDown(err)) return next(err);
    return res.render('public/get-involved', getInvolvedView(EMPTY_LOOKUPS, {
      dbDown: DB_DOWN_MESSAGE,
      values: { source_page: '/get-involved', country_code: '' },
    }));
  }
});

// ---------- Contact section and inquiry form ----------

async function loadInquiryLookups() {
  const [types, countries, areas, supports, ranges] = await Promise.all([
    queries.run('app-inquiry-types'),
    queries.run('app-countries'),
    queries.run('app-focus-areas'),
    queries.run('app-support-types'),
    queries.run('app-giving-ranges'),
  ]);
  return { types, countries, areas, supports, ranges };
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

const getInvolvedView = (lookups, overrides = {}) => ({
  ...contactView(lookups, { title: 'Get involved', embedContact: true, ...overrides }),
  paths: content.paths,
});

router.get('/contact', (req, res) => {
  const type = typeof req.query.type === 'string' ? `?type=${encodeURIComponent(req.query.type)}` : '';
  return res.redirect(301, `/get-involved${type}#inquiry`);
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
    return res.status(503).render('public/get-involved', getInvolvedView(EMPTY_LOOKUPS, { dbDown: DB_DOWN_MESSAGE }));
  }

  const { values, errors } = readInquiry(req.body, lookups);
  if (Object.keys(errors).length) {
    return res.status(400).render('public/get-involved', getInvolvedView(lookups, { values, errors }));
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
    return res.status(503).render('public/get-involved', getInvolvedView(EMPTY_LOOKUPS, { dbDown: 'The database is not connected, so your message was not saved. Please try again later.' }));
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
  if (!thanks) return res.redirect('/get-involved#contact');
  delete req.session.inquiryThanks;
  return res.render('public/thanks', { title: 'Message sent', thanks, paths: content.paths });
});

// Placeholder pages. Each comment names the build step that owns the real page
// (see PROTOTYPE_HANDOFF.md section 7a and the Trello board).
const placeholders = [
  { path: '/our-work', title: 'Our work', intro: 'Education, clean water and shelter, and job creation. For now, see Our work on the home page.' },
  { path: '/businesses', title: 'SR&C businesses', intro: 'SR&C is exploring future business pilots to create local jobs, including a cafe and shave-ice shop, farming and gardens. These initiatives are planned; this page will be updated as details are confirmed.' },
  { path: '/privacy', title: 'Privacy', intro: 'What information SR&C collects, why, and how to withdraw consent.' },
  // After the Musts are stable: Leaflet + OpenStreetMap from Q3, village-level points only. Should.
  { path: '/impact-map', title: 'Impact map', intro: 'A village-level impact map is planned and will use approved location data. For now, visit Our Work to learn about SR&C’s programs.' },
];

for (const page of placeholders) {
  router.get(page.path, (req, res) => res.render('public/coming-soon', page));
}

module.exports = router;
