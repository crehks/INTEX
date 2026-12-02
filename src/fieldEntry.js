// Field entry rules: which metrics belong to which entry type, and the server-side
// validation of one entry sent to POST /field/api/sync.
//
// The browser checks the same things so people get quick messages, but the browser is
// never trusted: a phone can send anything (an old app version, a tampered request), so
// every rule is enforced again here before a row is written. Allowed projects, entry
// types and metric types are passed in from the database on each request, so a project
// that is closed today is refused today.

const { readPhoto } = require('./fieldJpeg');

// Entry type code -> metric_type codes it may carry. The schema has no table for this,
// so it lives here, in one place, used by both the form (rendered into the page) and the
// validator. Mapping approved by Cameron on 2026-12-01 (CLASS_SCOPE.md).
const METRICS_BY_TYPE = {
  visit: ['wash_stations', 'children_in_school', 'widows_supported'],
  people_served: ['people_served', 'hours'],
  business_metrics: ['employees', 'hours', 'monthly_revenue', 'monthly_expenses'],
  story: [],
};

// Types that are meaningless without at least one number.
const METRIC_REQUIRED = new Set(['people_served', 'business_metrics']);

// Counts of people, stations or children are whole numbers; hours and money may have cents.
const WHOLE_NUMBER_UNITS = new Set(['people', 'stations', 'children']);

// entry_metric.value is numeric(14,2): anything at or above 10^12 would overflow. A far
// lower ceiling catches typos (an extra six zeros) long before that.
const MAX_METRIC_VALUE = 10000000;

// SR&C was founded in 2025, so no field entry can be dated before then.
const EARLIEST_DATE = '2025-01-01';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DEVICE_RE = /^[A-Za-z0-9._-]{1,64}$/;

const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v);

/** A real calendar date in YYYY-MM-DD form (rejects 2026-02-31). */
function isCalendarDate(v) {
  if (typeof v !== 'string' || !DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Trimmed string or '' for anything that is not a string. */
const text = (v) => (typeof v === 'string' ? v.trim() : '');

/**
 * Check one entry. Returns { errors } (field name -> message for a person) or
 * { entry } with clean, typed values ready for the SQL. recorded_by is NOT read from
 * the payload: the route takes it from the session.
 * @param {object} body  parsed JSON from the phone
 * @param {{projects: object[], entryTypes: object[], metricTypes: object[]}} lookups
 * @param {Date} [now]
 */
function validateEntry(body, lookups, now = new Date()) {
  const errors = {};
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};

  // ---- identity: the phone makes the UUID so a retry can never create a duplicate ----
  if (!isUuid(b.entry_id)) errors.entry_id = 'The entry id is missing or not a valid UUID.';
  const deviceId = text(b.device_id);
  if (!DEVICE_RE.test(deviceId)) errors.device_id = 'The device id is missing or has characters that are not allowed.';

  // ---- project and entry type must be ids that exist in the database right now ----
  const projectId = Number(b.project_id);
  if (!lookups.projects.some((p) => p.project_id === projectId)) errors.project_id = 'Choose a project from the list.';

  const entryTypeId = Number(b.entry_type_id);
  const entryType = lookups.entryTypes.find((t) => t.entry_type_id === entryTypeId);
  if (!entryType) errors.entry_type_id = 'Choose what kind of entry this is.';

  // ---- dates: the visit date, and when the phone saved it (used for newer-wins) ----
  // "Tomorrow" is allowed because Honiara (UTC+11) is a day ahead of the server's UTC
  // clock for 11 hours of every day.
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  if (!isCalendarDate(b.entry_date)) errors.entry_date = 'Enter the date of the visit.';
  else if (b.entry_date < EARLIEST_DATE || b.entry_date > tomorrow) errors.entry_date = 'The date must be between 1 January 2025 and today.';

  const recordedAt = typeof b.recorded_at === 'string' ? new Date(b.recorded_at) : null;
  // Five minutes of slack for a phone clock that runs a little fast.
  if (!recordedAt || Number.isNaN(recordedAt.getTime())) errors.recorded_at = 'The time the entry was saved is missing.';
  else if (recordedAt.getTime() > now.getTime() + 5 * 60 * 1000) errors.recorded_at = 'The phone clock is ahead of the real time. Check the date and time on the phone.';
  else if (recordedAt.toISOString().slice(0, 10) < EARLIEST_DATE) errors.recorded_at = 'The time the entry was saved is too old.';

  // ---- GPS: required, real numbers inside the world's bounds (matches field_entry_ck3) ----
  // 0,0 is in the ocean off Africa and is what broken GPS code sends, so it is refused.
  const lat = typeof b.latitude === 'number' ? b.latitude : NaN;
  const lng = typeof b.longitude === 'number' ? b.longitude : NaN;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) errors.gps = 'The location is missing. Wait for the GPS or tap "Try GPS again".';
  else if (lat < -90 || lat > 90 || lng < -180 || lng > 180 || (lat === 0 && lng === 0)) errors.gps = 'The location is not valid. Tap "Try GPS again".';

  // ---- note: optional except for a story, where it IS the story ----
  const note = text(b.note);
  if (note.length > 2000) errors.note = 'Keep the note under 2,000 characters.';
  if (entryType && entryType.code === 'story' && note.length < 20) errors.note = 'Write the story in the note (at least a sentence or two).';

  // ---- metrics: only the ones this entry type allows, each a sensible number ----
  const metrics = [];
  const rawMetrics = Array.isArray(b.metrics) ? b.metrics : [];
  if (b.metrics !== undefined && !Array.isArray(b.metrics)) errors.metrics = 'Metrics must be a list.';
  if (entryType) {
    const allowedCodes = METRICS_BY_TYPE[entryType.code] || [];
    const seen = new Set();
    for (const m of rawMetrics) {
      const id = Number(m && m.metric_type_id);
      const type = lookups.metricTypes.find((t) => t.metric_type_id === id);
      if (!type || !allowedCodes.includes(type.code)) {
        errors.metrics = `A ${entryType.label.toLowerCase()} entry cannot include that metric.`;
        continue;
      }
      const key = `metric_${type.code}`;
      if (seen.has(id)) { errors[key] = `${type.label} is listed twice.`; continue; }
      seen.add(id);
      const value = m.value;
      if (typeof value !== 'number' || !Number.isFinite(value)) errors[key] = `${type.label} must be a number.`;
      else if (value < 0) errors[key] = `${type.label} cannot be negative.`;
      else if (value > MAX_METRIC_VALUE) errors[key] = `${type.label} is too large. Check for extra zeros.`;
      else if (WHOLE_NUMBER_UNITS.has(type.unit) && !Number.isInteger(value)) errors[key] = `${type.label} must be a whole number.`;
      else if (Math.round(value * 100) / 100 !== value) errors[key] = `${type.label} can have at most 2 decimal places.`;
      else metrics.push({ metric_type_id: id, value });
    }
    if (METRIC_REQUIRED.has(entryType.code) && rawMetrics.length === 0) errors.metrics = 'Enter at least one number for this kind of entry.';
  }

  const hasPhoto = b.photo != null;
  const photo = hasPhoto ? readPhoto(b.photo) : {};
  if (photo.error) errors.photo = photo.error;

  // ---- consent: one row per person in the photo or story ----
  const consents = [];
  const rawConsents = Array.isArray(b.consents) ? b.consents : [];
  const isStory = entryType && entryType.code === 'story';
  if (isStory || hasPhoto) {
    if (rawConsents.length === 0) {
      errors.consents = hasPhoto
        ? 'Record consent for everyone in the photo before attaching it.'
        : 'Add the name of each person in the story and confirm they agreed.';
    }
    if (rawConsents.length > 20) errors.consents = 'An entry can list at most 20 people.';
    const names = new Set();
    rawConsents.slice(0, 20).forEach((c, i) => {
      const n = i + 1;
      const personName = text(c && c.person_name);
      const guardianName = text(c && c.guardian_name);
      const isMinor = Boolean(c && c.is_minor === true);
      if (!personName || personName.length > 120) errors[`consent_${n}_name`] = `Person ${n}: enter their name (up to 120 characters).`;
      else if (names.has(personName.toLowerCase())) errors[`consent_${n}_name`] = `Person ${n}: this name is already listed.`;
      if (isStory && !(c && c.consented === true)) errors[`consent_${n}_agreed`] = `Person ${n}: confirm they agreed to share their story.`;
      if (hasPhoto && !(c && c.photo_consented === true)) errors[`consent_${n}_photo`] = `Person ${n}: confirm they agreed to share the photo.`;
      // Children need a guardian's consent (brief; also consent_ck2 in the schema).
      if (isMinor && (!guardianName || guardianName.length > 120)) errors[`consent_${n}_guardian`] = `Person ${n}: a child needs the name of the parent or guardian who agreed.`;
      names.add(personName.toLowerCase());
      consents.push({ person_name: personName, is_minor: isMinor, guardian_name: isMinor ? guardianName : null });
    });
  } else if (rawConsents.length > 0) {
    errors.consents = 'Consent names are only recorded for a story or photo.';
  }

  if (Object.keys(errors).length) return { errors };
  return {
    entry: {
      entry_id: b.entry_id.toLowerCase(),
      project_id: projectId,
      entry_type_id: entryTypeId,
      entry_date: b.entry_date,
      device_id: deviceId,
      latitude: Math.round(lat * 1e6) / 1e6, // numeric(9,6)
      longitude: Math.round(lng * 1e6) / 1e6,
      note: note || null,
      recorded_at: recordedAt.toISOString(),
      metrics,
      consents,
      photo: photo.bytes,
      consent_scope: isStory ? (hasPhoto ? 'both' : 'story') : 'photo',
    },
  };
}

module.exports = { METRICS_BY_TYPE, METRIC_REQUIRED, WHOLE_NUMBER_UNITS, validateEntry, isUuid };
