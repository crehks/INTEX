// Email through the Resend REST API (the project's IS 403 external API call), sent from MAIL_FROM. Until the SR&C domain is verified in Resend,
// MAIL_FROM must be Resend's test sender, which delivers only to the account owner. MAIL_STUB=true (or USE_STUBS) logs instead of sending.
// Uses Node's built-in fetch(): [extra, not from class]; the in-class alternative is whatever HTTP-call method IS 403 taught.
const config = require('../config');

const RESEND_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 10000;

/**
 * Send one email.
 * @param {{ to: string, subject: string, text: string, html?: string, replyTo?: string }} message
 * @returns {Promise<{ id: string, stubbed: boolean }>}
 */
async function sendEmail({ to, subject, text, html, replyTo }) {
  if (config.useMailStub) {
    // Stub: log only, with the recipient masked (logs aren't a safe place for personal data).
    const masked = String(to).replace(/^(.).*(@.*)$/, '$1***$2');
    console.log(`[mail:stub] to=${masked} subject="${subject}" (${text.length} chars, not sent)`);
    return { id: `stub-${Date.now()}`, stubbed: true };
  }

  // Resend takes JSON. The API key goes only in the Authorization header and is never logged.
  const payload = { from: config.mail.from, to: [to], subject, text };
  if (html) payload.html = html;
  if (replyTo) payload.reply_to = replyTo;

  let response;
  try {
    response = await fetch(RESEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.mail.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS), // a hung request must not hang the page
    });
  } catch (err) {
    // Network failure or timeout; callers treat any throw as "not sent".
    throw new Error(`mail.sendEmail: could not reach Resend (${err.name})`);
  }

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    // Resend's error body has a message and name, neither contains the key.
    throw new Error(`mail.sendEmail: Resend rejected the send (HTTP ${response.status}: ${result.message || result.name || 'no detail'})`);
  }

  console.log(`[mail] sent id=${result.id}`);
  return { id: result.id, stubbed: false };
}

module.exports = { sendEmail };
