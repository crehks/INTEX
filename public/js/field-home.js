// Field home: draws "On this phone" from the IndexedDB queue (works offline) and
// "Review status" from GET /field/api/my-entries (online only, never cached).
// Redraws whenever the queue changes (the srca:queue event from field-queue.js).
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  // Badge text per state: always words; field.css adds a matching shape/color.
  // Design overhaul 2026-12-01 (team notes): a field worker needs three plain states,
  // Sent / Waiting to send / Needs a fix. Office review status is not shown, except
  // a returned entry, which needs a fix.
  function badge(rec) {
    if (rec.status === 'saved') return { cls: 'saved', text: 'Waiting to send' };
    if (rec.status === 'syncing') return { cls: 'syncing', text: 'Sending…' };
    if (rec.status === 'synced') return { cls: 'synced', text: 'Sent' };
    if (rec.retryable) {
      const secs = Math.max(0, Math.round((rec.next_try_at - Date.now()) / 1000));
      return { cls: 'retry', text: secs > 0 ? `Waiting to send, tries again in ${secs < 60 ? `${secs} s` : `${Math.round(secs / 60)} min`}` : 'Waiting to send, trying again soon' };
    }
    return { cls: 'fix', text: 'Needs a fix before it can send' };
  }

  const day = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

  // Build one card with createElement + textContent (never innerHTML with entry text,
  // so a note can never inject markup into the page).
  function card({ title, meta, badgeCls, badgeText, detail, editHref }) {
    const li = document.createElement('li');
    li.className = 'entry-card';
    const h = document.createElement('p');
    h.className = 'entry-card__title';
    h.textContent = title;
    const m = document.createElement('p');
    m.className = 'entry-card__meta';
    m.textContent = meta;
    const b = document.createElement('p');
    b.className = `entry-status entry-status--${badgeCls}`;
    b.textContent = badgeText;
    li.append(h, m, b);
    if (detail) {
      const d = document.createElement('p');
      d.className = 'entry-card__note';
      d.textContent = detail;
      li.append(d);
    }
    if (editHref) {
      const a = document.createElement('a');
      a.className = 'entry-card__edit';
      a.href = editHref;
      a.textContent = 'Edit';
      li.append(a);
    }
    return li;
  }

  async function renderPhone() {
    const { mine, others } = await window.srcaFieldQueue.myEntries();
    // Unsent first (they need attention), then newest.
    const order = { failed: 0, saved: 1, syncing: 2, synced: 3 };
    mine.sort((a, b) => (order[a.status] - order[b.status]) || b.updated_at.localeCompare(a.updated_at));
    const list = $('phone-list');
    list.textContent = '';
    mine.forEach((rec) => {
      const bd = badge(rec);
      list.append(card({
        title: `${rec.display.type}: ${rec.display.project}`,
        meta: `${day(rec.payload.entry_date)} · saved ${new Date(rec.updated_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
          + (rec.payload.photo || rec.photo_saved ? ' · Photo included' : ''),
        badgeCls: bd.cls,
        badgeText: bd.text,
        detail: rec.status === 'failed' ? rec.last_error : null,
        // Anything not mid-send can be edited; same UUID, newer time.
        editHref: rec.status === 'syncing' ? null : `/field/new?id=${encodeURIComponent(rec.entry_id)}`,
      }));
    });
    $('phone-empty').hidden = mine.length > 0;
    const note = $('others-note');
    note.hidden = others === 0;
    note.textContent = `${others} ${others === 1 ? 'entry belongs' : 'entries belong'} to another staff account on this phone. They send when that person signs in.`;
  }

  // Server view: what reviewers decided. Live only; offline it says so instead of
  // showing a stale copy.
  const reviewText = { pending: 'Sent', approved: 'Sent', rejected: 'Needs a fix' };
  const reviewCls = { pending: 'synced', approved: 'synced', rejected: 'fix' };
  async function renderReview() {
    const note = $('review-note');
    const list = $('review-list');
    if (!navigator.onLine) { note.textContent = 'Offline. This list shows when you have signal.'; list.textContent = ''; return; }
    try {
      const res = await fetch('/field/api/my-entries', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (res.status === 401) { note.textContent = 'Sign in again to see this list.'; list.textContent = ''; return; }
      const { entries } = await res.json();
      list.textContent = '';
      note.textContent = entries.length ? 'Your 10 newest entries that reached the office.' : 'Nothing has reached the office yet.';
      entries.forEach((e) => list.append(card({
        title: `${e.type}: ${e.project}`,
        meta: day(e.entry_date),
        badgeCls: reviewCls[e.review_status],
        badgeText: reviewText[e.review_status],
        detail: e.review_status === 'rejected' && e.review_note ? `What to fix: ${e.review_note}` : null,
      })));
    } catch (err) {
      note.textContent = 'Could not reach the office. This list shows when you have signal.';
    }
  }

  async function start() {
    await window.srcaFieldQueue.ready;
    // Arrived from the form: say what happened to THAT entry.
    const savedId = new URLSearchParams(window.location.search).get('saved');
    if (savedId) {
      const rec = await window.srcaFieldQueue.getEntry(savedId);
      const banner = $('saved-banner');
      banner.textContent = rec && rec.status === 'synced'
        ? 'Entry sent to the office.'
        : 'Entry saved on this phone. It will send itself when there is signal.';
      banner.hidden = false;
      banner.focus();
      // Drop ?saved= so a reload does not repeat the message.
      history.replaceState(null, '', '/field');
    }
    let lastStatuses = '';
    window.addEventListener('srca:queue', async () => {
      await renderPhone();
      // Refresh the server list only when something was actually sent.
      const { mine } = await window.srcaFieldQueue.myEntries();
      const statuses = mine.map((r) => r.status).join();
      if (statuses !== lastStatuses && mine.some((r) => r.status === 'synced')) renderReview();
      lastStatuses = statuses;
    });
    window.addEventListener('online', renderReview);
    window.addEventListener('offline', renderReview);
    setInterval(renderPhone, 15000); // keeps "tries again in ..." honest
    await renderPhone();
    renderReview();
  }
  start();
}());
