// AI assistant (a "Could": inquiry triage and draft replies). The brief requires an
// outage fallback, and that fallback is exactly what the stub returns, so staff
// always see the same message whether AI is switched off, unconfigured or down.
// Staff work never depends on this module succeeding.
const config = require('../config');

const UNAVAILABLE = 'AI unavailable';

/**
 * Suggest a type, focus area and owner for an inquiry, plus a draft reply.
 * @param {{ message: string, type?: string }} inquiry
 * @returns {Promise<{ available: false, message: string } | { available: true, triage: object, draft: string }>}
 */
async function triageInquiry(inquiry) {
  void inquiry;
  if (config.useStubs || !config.ai.apiKey) {
    return { available: false, message: UNAVAILABLE };
  }
  // No LLM call in pass 1. Return the fallback rather than throwing: an AI outage
  // must never block a staff member from answering an inquiry by hand.
  return { available: false, message: UNAVAILABLE };
}

module.exports = { triageInquiry, UNAVAILABLE };
