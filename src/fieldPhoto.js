const queries = require('./db');
const storage = require('./integrations/storage');
const { cleanJpeg } = require('./fieldJpeg');

const KEY_PREFIX = 'field-photos/';
const photoKey = (entryId) => `${KEY_PREFIX}${entryId}.jpg`;

function photoError(message) {
  return Object.assign(new Error(message), { code: 'PHOTO_INVALID' });
}

// Photo consent is linked to this specific photo. Keep a story-only or withdrawn
// consent record intact and never treat it as permission to publish the photo.
async function attachPhoto(client, entry, existing) {
  const key = photoKey(entry.entry_id);
  const photo = existing.find((row) => row.storage_key === key);
  if (photo) {
    const stored = await storage.getObject(key);
    const uploaded = stored && cleanJpeg(stored);
    const { rows: people } = await queries.runOn(client, 'app-field-photo-people', [photo.photo_id]);
    const names = new Set(people.map((row) => row.person_name.toLowerCase()));
    if (uploaded && uploaded.equals(entry.photo) && names.size === entry.consents.length &&
        entry.consents.every((person) => names.has(person.person_name.toLowerCase()))) return;
  }
  if (existing.length) {
    throw photoError('This entry already has a photo. Remove the unsent photo to save other changes.');
  }

  const { rows: consents } = await queries.runOn(client, 'app-field-photo-consents', [entry.entry_id]);
  const ids = [];
  for (const person of entry.consents) {
    const matches = consents.filter((row) => row.person_name.toLowerCase() === person.person_name.toLowerCase());
    if (matches.some((row) => row.withdrawn_at)) {
      throw photoError('A person listed for this photo has withdrawn consent. Remove the photo to save the entry.');
    }
    const existingConsent = matches.find((row) =>
      (row.consent_scope === 'both' || row.consent_scope === entry.consent_scope) &&
      row.is_minor === person.is_minor && row.guardian_name === person.guardian_name);
    if (existingConsent) {
      ids.push(existingConsent.consent_id);
    } else {
      const { rows: [row] } = await queries.runOn(client, 'app-field-photo-consent-insert', [
        entry.entry_id, person.person_name, person.is_minor, person.guardian_name, entry.consent_scope, entry.recorded_at,
      ]);
      ids.push(row.consent_id);
    }
  }
  const { rows: [created] } = await queries.runOn(client, 'app-field-photo-insert', [entry.entry_id, key]);
  for (const id of ids) await queries.runOn(client, 'app-field-photo-link', [created.photo_id, id]);

  // Write last while the entry is locked. The private filename is stable even if
  // the process loses its database connection just after writing it.
  await storage.putObject(key, entry.photo, 'image/jpeg');
}

async function sendPhoto(res, photo, cacheControl, recheck) {
  res.set('Cache-Control', cacheControl);
  const stored = photo && photo.storage_key === photoKey(photo.entry_id) && await storage.getObject(photo.storage_key);
  const bytes = stored && cleanJpeg(stored);
  if (!bytes || (recheck && !(await recheck()))) return res.status(404).end();
  res.type('jpeg').set('Content-Length', String(bytes.length)).end(bytes);
}

module.exports = { attachPhoto, sendPhoto, photoError };
