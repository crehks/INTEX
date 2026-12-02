// Field sync, network part: talks to the server and nothing else (no page code, no
// storage). field-queue.js decides WHAT to send and WHEN; this file only knows HOW.
//
// How a sync authenticates when the page was loaded hours ago, maybe offline:
//  - Session: the staff session cookie (express-session, httpOnly, 8 hours) is sent by
//    the browser automatically with every same-origin fetch. Nothing is stored in JS.
//  - CSRF: the token is never taken from the (possibly days-old, cached) page. Right
//    before each sync batch we ask GET /field/api/token for the session's current token.
//    The service worker never caches /field/api/*, so this is always a live answer.
//  - Session gone (expired, server restarted, signed out): the token call answers 401.
//    The queue stops, every entry stays on the phone, and the page asks the person to
//    sign in again. Nothing is deleted.
// fetch() and JSON are not from IS 403 class code; approved by Cameron 2026-12-01.
(function () {
  'use strict';

  // Slow 3G can stall a request forever. After this long we give up on the attempt
  // and the queue retries later; the server is idempotent, so a request that DID
  // arrive is harmless to send again.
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
