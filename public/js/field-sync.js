// Field sync, network part: how to talk to the server (field-queue.js decides what to send and when).
// - Session: the httpOnly session cookie is sent automatically with every same-origin fetch; nothing is stored in JS.
// - CSRF: never taken from the cached page; before each batch we ask GET /field/api/token for the current token (never cached by the service worker).
// - Session gone: the token call answers 401, the queue stops, entries stay on the phone and the person is asked to sign in. Nothing is deleted.
// fetch() and JSON are not from class code; approved by Cameron.
(function () {
  'use strict';

  // Slow 3G can stall a request forever, so give up after this long and retry later; the server is idempotent, so a request that did arrive is harmless to resend.
  const TIMEOUT_MS = 20000;

  /**
   * Ask the server who is signed in and for a fresh CSRF token.
   * @returns {Promise<{kind:'ok', token:string, user:{user_id:number, display_name:string}}|{kind:'signedout'}|{kind:'retry'}>}
   */
  async function getSession() {
    try {
      const res = await fetch('/field/api/token', {
        credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.status === 401 || res.redirected) return { kind: 'signedout' };
      if (!res.ok) return { kind: 'retry' };
      const body = await res.json();
      return { kind: 'ok', token: body.token, user: { user_id: body.user_id, display_name: body.display_name } };
    } catch (err) {
      return { kind: 'retry' }; // offline or timed out
    }
  }

  /**
   * Send one entry. Never throws. kind is one of:
   *   synced    saved (or already saved by an earlier try): mark it sent
   *   invalid   the server refused the content (body.errors); needs an edit, do not retry as is
   *   forbidden the UUID belongs to another account; needs a person, do not retry
   *   signedout the session ended; keep it and ask the person to sign in
   *   csrf      the token went stale; get a new one and send again
   *   retry     no signal, timeout or server error; keep it and try later
   */
  async function sendEntry(entry, token) {
    let res;
    let body = {};
    try {
      res = await fetch('/field/api/sync', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
        body: JSON.stringify(entry),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      body = await res.json().catch(() => ({}));
    } catch (err) {
      return { kind: 'retry', body };
    }
    if (res.ok && body.status === 'synced' && (!entry.photo || body.photo_saved === true)) return { kind: 'synced', body };
    if (res.status === 400 || res.status === 413) return { kind: 'invalid', body };
    if (res.status === 401) return { kind: 'signedout', body };
    if (res.status === 403 && body.status === 'csrf') return { kind: 'csrf', body };
    if (res.status === 403) return { kind: 'forbidden', body };
    return { kind: 'retry', body };
  }

  window.srcaFieldSync = { getSession, sendEntry };
}());
