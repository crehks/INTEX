// Express app: security headers, HTTPS, compression, static files, sessions, CSRF, views, routes and error handling.
// server.js starts it; keeping them apart lets tests load the app without opening a port.
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const expressLayouts = require('express-ejs-layouts');
const config = require('./config');
const db = require('./integrations/db');
const requireHttps = require('./middleware/https');
const session = require('./middleware/session');
const csrf = require('./middleware/csrf');
const navItems = require('./nav');
const adminNav = require('./adminNav');
const { organization } = require('./content');
const { hasRole } = require('./middleware/auth');
const { ACCESS } = require('./access');

const app = express();

// Behind the AWS load balancer, trust the first proxy so req.secure and req.ip reflect the real client.
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Health checks come first (no redirect, session or views). /health only says the process is up, so a database blip
// doesn't make the load balancer pull every instance. /health/deep also checks the database. Neither reveals detail.
app.get('/health', (req, res) => res.status(200).json({ status: 'ok' }));
app.get('/health/deep', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.status(200).json({ status: 'ok' });
  } catch (err) {
    console.error('[health/deep] database check failed:', err.message);
    res.status(503).json({ status: 'error' });
  }
});

app.use(requireHttps);

// helmet's default CSP allows scripts, styles and fonts from this site only; that works because there are no CDNs or inline scripts.
// HSTS is on (browsers honour it only over HTTPS). upgrade-insecure-requests is off locally.
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      'upgrade-insecure-requests': config.isProduction ? [] : null,
    },
  },
}));

// Compress text responses in the app so the field app's 1 MB budget holds on any host.
app.use(compression({
  filter: (req, res) => /webmanifest/.test(res.getHeader('Content-Type') || '') || compression.filter(req, res),
}));

// Static files are cached per kind: fonts for a year (a new font gets a new file name), field assets for a day,
// everything else 5 minutes then revalidated, so brand changes reach visitors quickly.
app.use(express.static(path.join(__dirname, '..', 'public'), {
  // Without this, a request for /field would redirect to /field/ instead of reaching the field app.
  redirect: false,
  setHeaders(res, filePath) {
    const p = filePath.replace(/\\/g, '/');
    if (p.endsWith('.webmanifest')) res.setHeader('Content-Type', 'application/manifest+json');
    // The service worker is always revalidated so fixes reach phones, and may control /field (its folder is /field/).
    if (p.endsWith('/public/field/sw.js')) {
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Service-Worker-Allowed', '/field');
      return;
    }
    if (p.includes('/public/fonts/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    else if (p.includes('/public/field/')) res.setHeader('Cache-Control', 'public, max-age=86400');
    // Client photos: a week; a changed photo gets a new file name.
    else if (p.includes('/public/img/photos/')) res.setHeader('Cache-Control', 'public, max-age=604800');
    else res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
  },
}));

// Body parsing: small form posts only (10 KB) to blunt oversized payloads. JSON is parsed only on the field sync route.
app.use(express.urlencoded({ extended: false, limit: '10kb' }));

app.use(session);
app.use(csrf.provideToken);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(expressLayouts);
app.set('layout', 'layouts/site');

// Values every template needs. currentPath marks the current nav link.
app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  res.locals.title = undefined;
  res.locals.navItems = navItems;
  res.locals.org = organization; // office address/phones for the footer (src/content.js)
  // Staff pages: requireLogin replaces this with the user re-read from the database.
  res.locals.currentUser = null;
  res.locals.hasRole = hasRole;
  res.locals.ACCESS = ACCESS; // role rules for views (src/access.js), same values the routes enforce
  res.locals.adminNav = adminNav;
  next();
});

// Every POST/PUT/PATCH/DELETE must carry the CSRF token. Applied app-wide so a new form can't forget it.
app.use(csrf.verifyToken);

app.use(require('./routes/public'));
app.use(require('./routes/admin'));
app.use(require('./routes/field'));

// 404 for anything no route claimed.
app.use((req, res) => {
  res.status(404).render('error', {
    title: 'Page not found',
    message: 'This page does not exist. Check the address, or use the menu to find what you need.',
  });
});

// Last-resort error handler: full error to the server log, a plain message to the browser, stack traces only in development.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  // The field sync API always answers in JSON so the phone can show a message instead of parsing HTML.
  if (req.path.startsWith('/field/api/') && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) {
    return res.status(err.status).json({ status: 'invalid', errors: { body: err.type === 'entity.too.large' ? 'The entry is too large.' : 'The entry is not valid JSON.' } });
  }
  // A body over the size limit is the sender's mistake, not a server fault.
  if (err.type === 'entity.too.large') {
    return res.status(413).render('error', {
      title: 'Message too long',
      message: 'What you sent is longer than this form accepts. Shorten it and try again.',
    });
  }
  console.error('[error]', err);
  return res.status(err.status || 500).render('error', {
    title: 'Something went wrong',
    message: 'The page could not load. Try again in a minute. If it keeps happening, contact SR&C staff.',
    detail: config.isProduction ? null : err.stack,
  });
});

module.exports = app;
