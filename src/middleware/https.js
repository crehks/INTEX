// Redirect HTTP to HTTPS in production. The ALB terminates TLS and forwards plain HTTP
// to the instance with an X-Forwarded-Proto header; with trust proxy = 1, req.secure
// reflects that header. Health checks are exempt because the ALB calls them over
// plain HTTP inside the VPC and expects a 200, not a 301.
//
// The redirect target is built from PUBLIC_BASE_URL rather than the request's Host
// header, so a forged Host header cannot turn this into an open redirect.
const config = require('../config');

const EXEMPT = new Set(['/health', '/health/deep']);

function requireHttps(req, res, next) {
  if (!config.isProduction || req.secure || EXEMPT.has(req.path)) return next();
  const target = new URL(req.originalUrl, config.publicBaseUrl);
  target.protocol = 'https:';
  return res.redirect(301, target.toString());
}

module.exports = requireHttps;
