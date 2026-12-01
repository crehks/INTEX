// Email. The real version calls the Resend REST API (POST https://api.resend.com/emails)
// and is the project's IS 403 external API call. It sends from SRCA's own domain so
// SPF, DKIM and DMARC pass (KR2). Pass 1 ships only the stub; the real send is built
// with the inquiry form, once the domain's DNS records are verified.
const config = require('../config');

/**
 * Send one email.
 * @param {{ to: string, subject: string, text: string, html?: string, replyTo?: string }} message
 * @returns {Promise<{ id: string, stubbed: boolean }>}
 */
async function sendEmail({ to, subject, text, html, replyTo }) {
  if (config.useStubs) {
    // Stub: log only. The recipient is masked because logs are not a safe place
    // for personal data, even locally.
    const masked = String(to).replace(/^(.).*(@.*)$/, '$1***$2');
    console.log(`[mail:stub] to=${masked} subject="${subject}" (${text.length} chars, not sent)`);
    return { id: `stub-${Date.now()}`, stubbed: true };
  }
  // Real implementation lands with the inquiry form (later step). Failing loudly is
  // safer than silently pretending an auto-reply went out.
  void html; void replyTo;
  throw new Error('mail.sendEmail: Resend integration not built yet (set USE_STUBS=true)');
}

module.exports = { sendEmail };
