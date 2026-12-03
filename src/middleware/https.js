// Redirect HTTP to HTTPS in production (the load balancer ends TLS and sets X-Forwarded-Proto). Health checks are exempt because they run over plain HTTP.
// The redirect target comes from PUBLIC_BASE_URL, not the Host header, so a forged Host can't cause an open redirect.
const config = require('../config');

const EXEMPT = new Set(['/health', '/health/deep']);

function requireHttps(req, res, next) {
  if (!config.isProduction || req.secure || EXEMPT.has(req.path)) return next();
  const target = new URL(req.originalUrl, config.publicBaseUrl);
  target.protocol = 'https:';
  return res.redirect(301, target.toString());
}

module.exports = requireHttps;
