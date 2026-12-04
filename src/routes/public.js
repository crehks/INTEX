// Public site: home (one long scroll), About, Get involved (with the inquiry form), Updates, Accountability and Privacy.
// Other pages from the brief render a "coming soon" page so a typed URL still works.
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

// The inquiry form's dropdowns depend on the database; office contact details do not.
const EMPTY_LOOKUPS = { types: [], countries: [], areas: [], supports: [], ranges: [] };

const router = express.Router();

// Format for people ("1,234", "15 November 2026"). Dates are plain strings, so format in UTC to avoid a time-zone shift.
const numberFormat = new Intl.NumberFormat('en');
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const formatDate = (iso) => (iso ? dateFormat.format(new Date(`${iso}T00:00:00Z`)) : null);

// Photo requests use the same publication rules as the gallery; check consent again after reading the file in case it changed.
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

// Home. Headline numbers come from approved field entries plus the client baseline, never typed-in values.
router.get('/', async (req, res) => {
  let results = [];
  let homeStories = [];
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
    // A database problem should not take down the home page: show an "unavailable" note and log the cause.
    console.error('[home] could not load results:', err.message);
    resultsError = true;
    areasError = true;
    results = [];
  }

  // Keep all three focus areas visible when the database is down or incomplete: static names, copy and photos always show; database programs and figures are layered in when available.
  const databaseAreasBySlug = new Map(areaRows.map((area) => [area.slug, area]));
  areaRows = Object.entries(content.focusAreas).map(([slug, area]) => ({
    slug,
    name: area.name,
    summary: area.blurb,
    ...(databaseAreasBySlug.get(slug) || {}),
    slug,
  }));

  // One focus area = database row + client copy and photos (src/content.js) + its headline figures.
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

  // One page-level "as of" date: the newest date behind any figure (ISO dates sort as text).
  const newestIso = results.map((r) => r.asOfIso).filter(Boolean).sort().pop();

  // The carousel shares Updates' publication/consent rules and additionally requires
  // a currently publishable field photo. A query failure never takes down Home.
  try {
    homeStories = await queries.run('app-public-home-stories');
  } catch (err) {
    console.error('[home] could not load project stories:', err.message);
  }

  // Explicitly requested, development-only visual fixtures. They are never queried
  // from or written to the database and are impossible to enable in production.
  let previewStories = false;
  if (!homeStories.length && !config.isProduction && req.query.previewStories === '1') {
    previewStories = true;
    homeStories = [
      { slug: null, title: 'A washroom at home', body: 'Preview sample. Replace this text with an approved field note about the work and what happened next.', project: 'Preview example', entry_date: null, photo_id: null, previewSrc: content.photos.washBathroom.src, alt_text: content.photos.washBathroom.alt, preview: true },
      { slug: null, title: 'A family water tank', body: 'Preview sample. Add the approved field story and context before publishing this project.', project: 'Preview example', entry_date: null, photo_id: null, previewSrc: content.photos.tankFamily.src, alt_text: content.photos.tankFamily.alt, preview: true },
    ];
  }

  res.set('Cache-Control', 'no-store');
  res.render('public/home', {
    title: null, // Home uses the site name alone as its <title>
    results,
    resultsError,
    areasError,
    focusAreas,
    photos: content.photos,
    homeStories,
    previewStories,
    paths: content.paths,
    asOf: formatDate(newestIso),
    asOfIso: newestIso,
  });
});

// About: history, values and partners, with a summary linking to Funding and accountability.
router.get('/about', async (req, res, next) => {
  let partners = content.organization.partners;
  try {
    partners = await queries.run('app-public-partners');
  } catch (err) {
    // Keep About readable on a local database that has not received the partner migration yet.
    if (!isDbDown(err) && err.code !== '42P01') return next(err);
    console.error('[about] using built-in partner list:', err.message);
  }
  return res.render('public/about', { title: 'About SR&C', photos: content.photos, workSnapshots: content.organization.workSnapshots, partners });
});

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

// Remember where the visitor came from. Only a path on this site is kept.
function sourcePath(req) {
  try {
    const ref = new URL(req.get('referer') || '', `${req.protocol}://${req.get('host')}`);
    if (ref.host === req.get('host') && ref.pathname !== '/contact') return (ref.pathname + ref.search).slice(0, 200);
  } catch { /* no or bad referer */ }
  return req.originalUrl.slice(0, 200);
}

const contactView = (lookups, overrides) => ({
  title: 'Contact us',
  embedContact: false,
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

// Keep old Contact links working, but bring every visitor to the single Get involved inquiry page.
router.get('/contact', (req, res) => {
  const type = typeof req.query.type === 'string' && /^[a-z0-9_-]+$/.test(req.query.type)
    ? `?type=${encodeURIComponent(req.query.type)}`
    : '';
  return res.redirect(302, `/get-involved${type}#inquiry`);
});

// Order matters: rate limit first (cheapest refusal), CSRF is checked app-wide, then the honeypot drops bot posts.
// The save is one transaction, so a half-saved inquiry cannot exist.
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

  // The sender's IP is stored only as a keyed hash: enough to spot repeat spam without keeping the address.
  const ipHash = crypto.createHmac('sha256', config.sessionSecret).update(String(req.ip)).digest('hex');
  const now = new Date();

  let inquiryId;
  try {
    inquiryId = await queries.withTransaction(async (client) => {
      // A repeat submitter matches one contact by email.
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

  // Who answers this kind of inquiry.
  const [owner] = await queries.run('app-inquiry-owner', [values.inquiry_type_id]).catch(() => []);

  // Auto-reply to the sender and a note to the owner. A mail failure never loses the inquiry; it is already saved.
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

  // Post/redirect/get: reloading the thank-you page never resubmits.
  req.session.inquiryThanks = { name: values.full_name, owner: owner ? owner.display_name : null, type: owner ? owner.type_label : null };
  return res.redirect(303, '/contact/thanks');
});

router.get('/contact/thanks', (req, res) => {
  const thanks = req.session.inquiryThanks;
  if (!thanks) return res.redirect('/get-involved#inquiry');
  delete req.session.inquiryThanks;
  return res.render('public/thanks', { title: 'Message sent', thanks, paths: content.paths });
});

// Updates (published stories, pages, business profiles)
// Reads the consent-aware query, so withdrawing consent removes a story at once. Drafts and archived versions are never shown, and text is escaped.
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
  // A slug is lowercase letters, numbers and hyphens, so anything else cannot exist and skips the database.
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

// Funding and accountability
// No dollar amounts: SR&C has given no real figures, and sample rows must never be shown as real. No payments happen here.
router.get('/accountability', (req, res) => {
  res.render('public/accountability', { title: 'Funding and accountability' });
});

router.get('/privacy', (req, res) => res.render('public/privacy', { title: 'Privacy' }));

// Placeholder pages for features built later.
const placeholders = [
  { path: '/our-work', title: 'Our work', intro: 'Education, clean water and shelter, and job creation. For now, see Our work on the home page.' },
  { path: '/businesses', title: 'SR&C businesses', intro: 'SR&C is exploring future business pilots to create local jobs, including a cafe and shave-ice shop, farming and gardens. These initiatives are planned; this page will be updated as details are confirmed.' },
  // Later: village-level map (Leaflet + OpenStreetMap).
  { path: '/impact-map', title: 'Impact map', intro: 'A village-level impact map is planned and will use approved location data. For now, visit Our Work to learn about SR&C’s programs.' },
];

for (const page of placeholders) {
  router.get(page.path, (req, res) => res.render('public/coming-soon', page));
}

module.exports = router;
