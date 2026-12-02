// Field entry form: GPS, showing the right metrics for the entry type, consent rows for
// a story, checking the form, then SAVING TO THE PHONE FIRST (srcaFieldQueue.saveEntry,
// IndexedDB) and only then trying to send. With no signal the entry simply waits in the
// queue; nothing typed is ever lost to a failed upload. ?id=<uuid> edits a saved entry.
// Plain DOM (getElementById, addEventListener, createElement) as in IS 403; the GPS
// (navigator.geolocation) and crypto.randomUUID() calls were approved by Cameron
// 2026-12-01 as not from class code.
(function () {
  'use strict';

  const rules = JSON.parse(document.getElementById('field-rules').textContent);
  const form = document.getElementById('entry-form');
  const $ = (id) => document.getElementById(id);

  // ---------- Entry id: made on the phone, so a re-sent entry is the same entry ----------
  // A new entry gets a new UUID; editing (?id=...) keeps the entry's UUID, so the server
  // replaces the older version instead of creating a second entry.
  const editId = new URLSearchParams(window.location.search).get('id');
  let entryId = editId || crypto.randomUUID();
  let deviceId = null; // this phone's id, from IndexedDB (set in init below)
  let original = null; // the saved record when editing
  let photo = null;
  let preparingPhoto = false;
  let photoSaved = false;
  let photoOwnerId = null;
  const photoInput = $('photo');

  // Today's date in the phone's own time zone (toISOString would give UTC, which is
  // yesterday in Honiara for 11 hours of every day).
  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  $('entry_date').value = today();
  $('entry_date').max = today();

  // ---------- GPS ----------
  let position = null;

  function findLocation() {
    position = null;
    const status = $('gps-status');
    if (!('geolocation' in navigator)) {
      status.textContent = 'This phone cannot share its location. The entry cannot be sent without it.';
      return;
    }
    status.textContent = 'Finding your location…';
    $('gps-retry').disabled = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        position = { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy };
        status.textContent = `Location found (within about ${Math.round(position.accuracy)} m): ${position.latitude.toFixed(5)}, ${position.longitude.toFixed(5)}`;
        status.dataset.state = 'ok';
        $('gps-retry').disabled = false;
        clearError('gps');
      },
      (err) => {
        // Plain words for each failure, and what to do about it.
        const why = err.code === 1
          ? 'Location permission is off. Allow location for this site in the browser settings, then tap "Try GPS again".'
          : err.code === 3
            ? 'The GPS took too long. Move to open sky and tap "Try GPS again".'
            : 'The location could not be found. Tap "Try GPS again".';
        status.textContent = why;
        status.dataset.state = 'error';
        $('gps-retry').disabled = false;
      },
      // High accuracy (real GPS, not just cell towers); up to 30 s on a slow phone; a fix
      // from the last minute is fine for a visit.
      { enableHighAccuracy: true, timeout: 30000, maximumAge: 60000 },
    );
  }
  $('gps-retry').addEventListener('click', findLocation);

  // ---------- Metrics and consent follow the entry type ----------
  function onTypeChange() {
    const typeId = $('entry_type_id').value;
    const allowed = (rules.metricsByType[typeId] || []).map(String);
    document.querySelectorAll('[data-metric]').forEach((row) => {
      const show = allowed.includes(row.dataset.metric);
      row.hidden = !show;
      if (!show) row.querySelector('input').value = ''; // never send a hidden value
    });
    $('metrics').hidden = allowed.length === 0;
    $('metrics-req').hidden = !rules.metricRequired.map(String).includes(typeId);

    const isStory = typeId === String(rules.storyTypeId);
    $('story-consent-req').hidden = !isStory;
    document.querySelectorAll('[data-story-consent]').forEach((row) => { row.hidden = !isStory; });
    $('note-req').hidden = !isStory;
    if (isStory && $('consent-list').children.length === 0) addPerson();
    updatePhoto();
  }
  $('entry_type_id').addEventListener('change', onTypeChange);

  // One consent row: name, agreed checkbox, "under 18" checkbox that reveals the guardian.
  let personCount = 0;
  function addPerson() {
    personCount += 1;
    const n = personCount;
    const li = document.createElement('li');
    li.className = 'consent-row';
    li.dataset.person = String(n);
    li.innerHTML = `
      <div class="form-field">
        <label class="form-field__label" for="consent_${n}_name">Person's name</label>
        <input class="form-field__input" id="consent_${n}_name" maxlength="120" autocomplete="off" aria-describedby="consent_${n}_name-error">
        <p class="form-field__error" id="consent_${n}_name-error" hidden></p>
      </div>
      <div class="check" data-story-consent>
        <input type="checkbox" id="consent_${n}_agreed" aria-describedby="consent_${n}_agreed-error">
        <label for="consent_${n}_agreed">They agreed to share their story on the SR&amp;C site</label>
      </div>
      <p class="form-field__error" id="consent_${n}_agreed-error" hidden></p>
      <div class="check">
        <input type="checkbox" id="consent_${n}_photo" aria-describedby="consent_${n}_photo-error">
        <label for="consent_${n}_photo">They agreed to share this photo on the SR&amp;C site</label>
      </div>
      <p class="form-field__error" id="consent_${n}_photo-error" hidden></p>
      <div class="check">
        <input type="checkbox" id="consent_${n}_minor">
        <label for="consent_${n}_minor">This person is under 18</label>
      </div>
      <div class="form-field" id="consent_${n}_guardian-row" hidden>
        <label class="form-field__label" for="consent_${n}_guardian">Parent or guardian who agreed</label>
        <input class="form-field__input" id="consent_${n}_guardian" maxlength="120" autocomplete="off" aria-describedby="consent_${n}_guardian-error">
        <p class="form-field__error" id="consent_${n}_guardian-error" hidden></p>
      </div>
      <button class="btn btn--text" type="button" data-remove>Remove this person</button>`;
    li.querySelector(`#consent_${n}_minor`).addEventListener('change', (e) => {
      li.querySelector(`#consent_${n}_guardian-row`).hidden = !e.target.checked;
    });
    li.querySelector('[data-remove]').addEventListener('click', () => {
      li.remove();
      updatePhoto();
      $('consent-add').focus(); // keep keyboard focus somewhere sensible
    });
    li.querySelector('[data-story-consent]').hidden = $('entry_type_id').value !== String(rules.storyTypeId);
    $('consent-list').appendChild(li);
    return li;
  }
  $('consent-add').addEventListener('click', () => {
    addPerson().querySelector('input').focus();
    updatePhoto();
  });

  function readConsents() {
    return Array.from($('consent-list').children, (row, index) => {
      const n = row.dataset.person;
      const minor = $(`consent_${n}_minor`).checked;
      return {
        n: index + 1,
        person_name: $(`consent_${n}_name`).value.trim(),
        consented: $(`consent_${n}_agreed`).checked,
        photo_consented: $(`consent_${n}_photo`).checked,
        is_minor: minor,
        guardian_name: minor ? $(`consent_${n}_guardian`).value.trim() : null,
      };
    });
  }

  function photoConsentReady(consents) {
    const names = new Set(consents.map((person) => person.person_name.toLowerCase()));
    return consents.length > 0 && consents.length <= 20 && names.size === consents.length &&
      consents.every((person) => person.person_name && person.photo_consented &&
        (!person.is_minor || person.guardian_name));
  }

  function updatePhoto() {
    const allowed = hasPhotoAccess();
    photoInput.disabled = !allowed || photoSaved || preparingPhoto || !photoConsentReady(readConsents());
    $('photo-preview').hidden = !allowed || !photo;
    $('photo-remove').hidden = !allowed || !photo;
    if (allowed && photo) $('photo-preview').src = `data:image/jpeg;base64,${photo.data}`;
    else $('photo-preview').removeAttribute('src');
    let status = 'Ready to take or choose one photo.';
    if (!allowed) status = 'Sign in while online to take or view draft photos on this device.';
    else if (photoSaved) status = 'Photo sent with this entry.';
    else if (preparingPhoto) status = 'Preparing photo…';
    else if (photoInput.disabled) status = 'Record consent for everyone in the photo to enable capture.';
    else if (photo) status = 'Photo ready to save with the entry.';
    $('photo-status').textContent = status;
  }

  function hasPhotoAccess() {
    return Boolean(photoOwnerId && window.srcaFieldQueue.getPhotoOwnerId() === photoOwnerId);
  }

  function checkPhotoAccess() {
    if ((photo || photoSaved || preparingPhoto) && !hasPhotoAccess()) window.location.replace('/field');
  }

  window.addEventListener('focus', checkPhotoAccess);
  window.addEventListener('pageshow', checkPhotoAccess);
  document.addEventListener('visibilitychange', checkPhotoAccess);

  // The canvas writes a fresh JPEG, leaving the source file and its location metadata
  // off the queue. Limit the dimensions first, then lower JPEG quality and dimensions.
  async function preparePhoto(file) {
    const picture = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    try {
      let scale = Math.min(1, 1280 / Math.max(picture.width, picture.height));
      for (let attempt = 0; attempt < 7; attempt += 1) {
        canvas.width = Math.max(1, Math.round(picture.width * scale));
        canvas.height = Math.max(1, Math.round(picture.height * scale));
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(picture, 0, 0, canvas.width, canvas.height);
        for (const quality of [0.85, 0.65, 0.45]) {
          const url = canvas.toDataURL('image/jpeg', quality);
          const prefix = 'data:image/jpeg;base64,';
          if (url.startsWith(prefix) && url.length - prefix.length <= 200000) {
            return { type: 'image/jpeg', data: url.slice(prefix.length) };
          }
        }
        scale *= 0.75;
      }
    } finally {
      picture.close();
    }
    throw new Error('JPEG size limit');
  }

  $('consent').addEventListener('input', updatePhoto);
  photoInput.addEventListener('change', async () => {
    const file = photoInput.files[0];
    photoInput.value = '';
    if (!file || photoInput.disabled) return;
    preparingPhoto = true;
    $('submit').disabled = true;
    clearError('photo');
    updatePhoto();
    try {
      const prepared = await preparePhoto(file);
      if (hasPhotoAccess() && photoConsentReady(readConsents())) photo = prepared;
    } catch (err) {
      showErrors({ photo: 'This photo could not be made into a JPEG of 150 KB or less. Choose another image.' });
    } finally {
      preparingPhoto = false;
      $('submit').disabled = false;
      updatePhoto();
    }
  });
  $('photo-remove').addEventListener('click', () => {
    photo = null;
    clearError('photo');
    updatePhoto();
    (photoInput.disabled ? $('consent-add') : photoInput).focus();
  });

  // ---------- Build the entry exactly as the server expects it ----------
  function buildEntry() {
    const metrics = [];
    document.querySelectorAll('[data-metric]:not([hidden]) input').forEach((input) => {
      const raw = input.value.trim().replace(/,/g, '');
      if (raw === '') return;
      // Number('') is 0 and Number('12abc') is NaN; the check below reports NaN as an error.
      metrics.push({ metric_type_id: Number(input.closest('[data-metric]').dataset.metric), value: Number(raw), code: input.dataset.code });
    });
    const isStory = $('entry_type_id').value === String(rules.storyTypeId);
    return {
      entry_id: entryId,
      device_id: deviceId,
      project_id: Number($('project_id').value) || null,
      entry_type_id: Number($('entry_type_id').value) || null,
      entry_date: $('entry_date').value,
      latitude: position ? position.latitude : null,
      longitude: position ? position.longitude : null,
      note: $('note').value.trim(),
      recorded_at: new Date().toISOString(),
      metrics,
      consents: isStory || photo ? readConsents().map((person) => ({ ...person, consented: isStory && person.consented })) : [],
      ...(photo && { photo }),
    };
  }

  // ---------- Checks in the browser (the server repeats every one) ----------
  function check(entry) {
    const errors = {};
    if (!entry.project_id) errors.project_id = 'Choose a project.';
    if (!entry.entry_type_id) errors.entry_type_id = 'Choose what kind of entry this is.';
    if (!entry.entry_date) errors.entry_date = 'Enter the date of the visit.';
    else if (entry.entry_date > today() || entry.entry_date < '2025-01-01') errors.entry_date = 'The date must be between 1 January 2025 and today.';
    if (entry.latitude === null) errors.gps = 'The location is still missing. Wait for it, or tap "Try GPS again".';
    entry.metrics.forEach((m) => {
      if (!Number.isFinite(m.value)) errors[`metric_${m.code}`] = 'Enter a number, for example 12.';
      else if (m.value < 0) errors[`metric_${m.code}`] = 'This cannot be negative.';
      else if (rules.wholeNumberMetrics.includes(m.metric_type_id) && !Number.isInteger(m.value)) errors[`metric_${m.code}`] = 'Enter a whole number.';
    });
    if (rules.metricRequired.includes(entry.entry_type_id) && entry.metrics.length === 0) errors.metrics = 'Enter at least one number for this kind of entry.';
    if (entry.entry_type_id === rules.storyTypeId) {
      if (entry.note.length < 20) errors.note = 'Write the story in the note (at least a sentence or two).';
      if (entry.consents.length === 0) errors.consents = 'Add each person in the story.';
      entry.consents.forEach((c) => {
        if (!c.person_name) errors[`consent_${c.n}_name`] = 'Enter this person\'s name.';
        if (!c.consented) errors[`consent_${c.n}_agreed`] = 'Confirm they agreed, or remove this person.';
        if (c.is_minor && !c.guardian_name) errors[`consent_${c.n}_guardian`] = 'A child needs the name of the parent or guardian who agreed.';
      });
    }
    if (entry.photo && !photoConsentReady(entry.consents)) {
      errors.consents = 'Record consent for everyone in the photo, or remove the photo.';
    }
    return errors;
  }

  // ---------- Showing messages ----------
  function clearError(key) {
    const p = $(`${key}-error`);
    if (!p) return;
    p.hidden = true;
    p.textContent = '';
    const input = document.querySelector(`[aria-describedby~="${key}-error"]`);
    if (input) input.removeAttribute('aria-invalid');
  }

  function showErrors(errors) {
    document.querySelectorAll('.form-field__error').forEach((p) => clearError(p.id.replace(/-error$/, '')));
    const list = $('error-summary-list');
    list.textContent = '';
    Object.entries(errors).forEach(([key, message]) => {
      // Server keys for consent rows count people 1, 2, 3 in the order sent; map them
      // back to the row ids on this page.
      let pageKey = key;
      const m = key.match(/^consent_(\d+)_(\w+)$/);
      if (m) {
        const row = document.querySelectorAll('.consent-row')[Number(m[1]) - 1];
        if (row) pageKey = `consent_${row.dataset.person}_${m[2]}`;
      }
      const p = $(`${pageKey}-error`) || $(`${key}-error`);
      if (p) {
        p.textContent = message;
        p.hidden = false;
        const input = document.querySelector(`[aria-describedby~="${p.id}"]`);
        if (input) input.setAttribute('aria-invalid', 'true');
      }
      // Each summary item links to its field, so a tap jumps straight there.
      const li = document.createElement('li');
      const target = p ? document.querySelector(`[aria-describedby~="${p.id}"]`) : null;
      if (target && target.id) {
        const a = document.createElement('a');
        a.href = `#${target.id}`;
        a.textContent = message;
        li.appendChild(a);
      } else {
        li.textContent = message;
      }
      list.appendChild(li);
    });
    $('error-summary').hidden = false;
    $('error-summary').focus();
  }

  function setResult(kind, message) {
    const r = $('result');
    r.className = `form-banner form-banner--${kind}`;
    r.textContent = message;
    r.hidden = false;
  }

  // ---------- Submit: save on the phone, then try to send ----------
  form.addEventListener('submit', async (event) => {
    event.preventDefault(); // never a normal form POST
    if (preparingPhoto || $('submit').disabled) return;
    if ((photo || photoSaved) && !hasPhotoAccess()) {
      setResult('error', 'Sign in to the account that owns this photo draft before saving.');
      return;
    }
    const entry = buildEntry();
    const errors = check(entry);
    if (Object.keys(errors).length) { showErrors(errors); return; }
    $('error-summary').hidden = true;

    // Strip the page-only helpers; recorded_at is set by saveEntry (newer wins).
    entry.metrics = entry.metrics.map(({ metric_type_id, value }) => ({ metric_type_id, value }));
    entry.consents = entry.consents.map(({ n, ...c }) => c);
    const display = {
      project: $('project_id').selectedOptions[0].textContent,
      type: $('entry_type_id').selectedOptions[0].textContent,
    };

    const button = $('submit');
    button.disabled = true;
    button.textContent = 'Saving…';
    try {
      await window.srcaFieldQueue.saveEntry(entry, display); // committed to the phone
    } catch (err) {
      // Storage full or blocked (private browsing): say so plainly; the form is untouched.
      button.disabled = false;
      button.textContent = 'Save entry';
      setResult('error', 'This phone could not save the entry (storage is full or blocked). Nothing was lost from the form; free some space and tap "Save entry" again.');
      $('result').focus();
      return;
    }

    // Saved. Now try to send right away; with no signal this returns quickly and the
    // entry stays "Saved on phone" until the next sync.
    button.textContent = navigator.onLine ? 'Sending…' : 'Saved';
    if (navigator.onLine) await window.srcaFieldQueue.syncAll();
    const rec = await window.srcaFieldQueue.getEntry(entryId);

    // The server refused the content: stay here so the person can fix it now.
    if (rec && rec.status === 'failed' && !rec.retryable && rec.last_errors) {
      button.disabled = false;
      button.textContent = 'Save entry';
      showErrors(rec.last_errors);
      return;
    }
    // Everything else (sent, waiting for signal, retrying) is handled from the list.
    window.location.assign(`/field?saved=${encodeURIComponent(entryId)}`);
  });

  // ---------- Start: new entry, or load a saved one to edit ----------
  async function init() {
    await window.srcaFieldQueue.ready;
    photoOwnerId = window.srcaFieldQueue.getPhotoOwnerId();
    updatePhoto();
    deviceId = await window.srcaFieldQueue.getDeviceId();
    if (!editId) { findLocation(); return; }

    original = await window.srcaFieldQueue.getEntry(editId);
    const user = await window.srcaFieldQueue.getUser();
    const needsLogin = await window.srcaFieldQueue.getMeta('needsLogin');
    if (!original || (original.user_id && (!user || original.user_id !== user.user_id)) ||
        ((original.payload.photo || original.photo_saved) && (!hasPhotoAccess() ||
          original.user_id !== photoOwnerId || (navigator.onLine && needsLogin)))) {
      setResult('error', 'That entry is not on this phone. Starting a new entry instead.');
      entryId = crypto.randomUUID();
      findLocation();
      return;
    }
    const p = original.payload;
    photo = p.photo || null;
    photoSaved = original.photo_saved === true && !photo;
    $('form-title').textContent = 'Edit entry';
    document.title = 'Edit entry | SR&C';
    $('project_id').value = String(p.project_id);
    $('entry_type_id').value = String(p.entry_type_id);
    onTypeChange();
    $('entry_date').value = p.entry_date;
    $('note').value = p.note || '';
    (p.metrics || []).forEach((m) => { const input = $(`metric_${m.metric_type_id}`); if (input) input.value = String(m.value); });
    // Consent rows: onTypeChange added one empty row for a story; fill rows in order.
    $('consent-list').textContent = '';
    (p.consents || []).forEach((c) => {
      const row = addPerson();
      const n = row.dataset.person;
      $(`consent_${n}_name`).value = c.person_name;
      $(`consent_${n}_agreed`).checked = Boolean(c.consented);
      $(`consent_${n}_photo`).checked = Boolean(c.photo_consented);
      $(`consent_${n}_minor`).checked = Boolean(c.is_minor);
      $(`consent_${n}_guardian-row`).hidden = !c.is_minor;
      if (c.is_minor) $(`consent_${n}_guardian`).value = c.guardian_name || '';
    });
    if (String(p.entry_type_id) === String(rules.storyTypeId) && !$('consent-list').children.length) addPerson();
    updatePhoto();
    // Keep the location recorded with the entry (the visit happened there); "Try GPS
    // again" replaces it if needed.
    position = { latitude: p.latitude, longitude: p.longitude, accuracy: null };
    $('gps-status').textContent = `Using the location saved with this entry: ${Number(p.latitude).toFixed(5)}, ${Number(p.longitude).toFixed(5)}`;
    $('gps-status').dataset.state = 'ok';
    if (original.status === 'synced') {
      setResult('ok', 'This entry was already sent. Saving a change sends the new version, and it goes back for review.');
    }
    if (original.last_errors) showErrors(original.last_errors);
  }
  init();
}());
