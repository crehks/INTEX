// Public site routes. Only Home is real in pass 1; the rest render a titled
// "Coming soon" page inside the shared layout so navigation works end to end and
// each teammate can replace one route without touching the others.
const express = require('express');
const queries = require('../db');
const { inquiryLimiter, honeypot } = require('../middleware/rateLimit');

const router = express.Router();

// Per-focus-area pages (/our-work/<slug>) are not built yet. Flip this to true when
// that route exists and the Home cards will link to each area's own page.
const OUR_WORK_DETAIL_BUILT = false;
const focusAreaHref = (slug) => (OUR_WORK_DETAIL_BUILT && slug ? `/our-work/${encodeURIComponent(slug)}` : '/our-work');

// Format for people, not machines: "1,234" and "15 November 2026". Dates arrive as
// 'YYYY-MM-DD' strings (see integrations/db.js), so they are formatted in UTC to
// avoid a time-zone shift.
const numberFormat = new Intl.NumberFormat('en');
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const formatDate = (iso) => (iso ? dateFormat.format(new Date(`${iso}T00:00:00Z`)) : null);

// Home: headline results come from Q1 (approved field entries + client baseline),
// never from typed-in numbers, so the page can only show what the records support.
router.get('/', async (req, res) => {
  let results = [];
  let focusAreas = [];
  let resultsError = false;

  try {
    const [resultRows, areaRows] = await Promise.all([queries.run('q01'), queries.run('app-focus-areas')]);
    results = resultRows.map((r) => ({
      label: r.headline_label,
      value: numberFormat.format(Number(r.value)),
      asOfIso: r.as_of_date,
    }));
    focusAreas = areaRows.map((a) => ({ ...a, href: focusAreaHref(a.slug) }));
  } catch (err) {
    // A database hiccup should not take the whole Home page down. Show the page
    // with an honest "unavailable" note and log the cause for staff.
    console.error('[home] could not load results:', err.message);
    resultsError = true;
  }

  // One page-level "as of" date: the newest date behind any figure shown. ISO
  // 'YYYY-MM-DD' strings sort correctly as plain text.
  const newestIso = results.map((r) => r.asOfIso).filter(Boolean).sort().pop();

  res.render('public/home', {
    title: null, // Home uses the site name alone as its <title>
    results,
    focusAreas,
    resultsError,
    asOf: formatDate(newestIso),
    asOfIso: newestIso,
  });
});

// Placeholder pages. Each comment names the build step that owns the real page
// (see PROTOTYPE_HANDOFF.md section 7a and the Trello board).
const placeholders = [
  // Tue/Wed public pages from DB rows (content_item via Q5, leader, partners). Trim scope.
  { path: '/about', title: 'About SR&C', intro: 'Who we are, our leadership, legal status and partners.' },
  // Wed: per focus area pages with results from Q2 and stories. Trim scope.
  { path: '/our-work', title: 'Our work', intro: 'Education, clean water and shelter, and job creation, with results from approved field records.' },
  // Wed: one profile per SR&C-owned business (cafe and shave ice, farming and gardens). Trim scope.
  { path: '/businesses', title: 'SR&C businesses', intro: 'The businesses SR&C runs to create local jobs.' },
  // Wed: fund_allocation summary amounts + public documents. Trim scope.
  { path: '/accountability', title: 'Where the money goes', intro: 'How funds are allocated, with published reports.' },
  // Tue: donor, university and business paths. Every path ends at the inquiry form; no donations or payments.
  { path: '/get-involved', title: 'Get involved', intro: 'Ways to partner with SR&C. Every path leads to a short inquiry form so our team can reply to you personally.' },
  // Tue morning: inquiry form writing Q6 (contact + inquiry) and the auto-reply. Protect.
  { path: '/contact', title: 'Contact us', intro: 'Send SR&C a message and a named staff member will reply within five business days.' },
  // Thu: short privacy policy (what we collect, why, consent, withdrawal). Trim scope.
  { path: '/privacy', title: 'Privacy', intro: 'What information SR&C collects, why, and how to withdraw consent.' },
  // After the Musts are stable: Leaflet + OpenStreetMap from Q3, village-level points only. Should.
  { path: '/impact-map', title: 'Impact map', intro: 'Where SR&C works, shown at village level.' },
];

for (const page of placeholders) {
  router.get(page.path, (req, res) => res.render('public/coming-soon', page));
}

// Inquiry form submission. The form itself is built in the next step (Q6 + inquiry
// insert + auto-reply); the protections are wired now so that step cannot ship
// without them. Order matters: the rate limit runs first (cheapest refusal), the CSRF
// token is already checked app-wide in app.js, then the honeypot drops bot posts.
router.post('/contact', inquiryLimiter, honeypot('website'), (req, res) => {
  res.status(503).render('public/coming-soon', {
    title: 'Contact us',
    intro: 'The inquiry form is not live yet, so your message was not saved. Please try again soon.',
  });
});

module.exports = router;
