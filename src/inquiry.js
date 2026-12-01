// Inquiry form: read and check what the visitor sent (brief, "Draft database fields:
// Inquiry form"). The server is the real check; the browser's `required` attributes
// are only a convenience. Returns clean values plus one plain-language message per
// field, keyed by the field's name, so the page can show each next to its field.

const MAX = { name: 120, email: 254, phone: 40, organization: 160, role: 100, region: 80, program: 120, message: 4000 };

// Which conditional fields each inquiry type uses (codes from inquiry_type).
const ORG_REQUIRED = ['funder', 'university', 'business'];       // "if not an individual"
const GIVING_TYPES = ['donor', 'funder'];                           // "donors and funders only"
const UNIVERSITY_TYPES = ['university'];                            // "universities only"

const text = (v) => (typeof v === 'string' ? v.trim() : '');
// Checkbox groups arrive as a string (one box) or an array (several boxes).
const list = (v) => (Array.isArray(v) ? v : v === undefined ? [] : [v]).map(Number).filter(Number.isInteger);

/**
 * @param {object} body  req.body from the form
 * @param {{ types: object[], countries: object[], areas: object[], supports: object[], ranges: object[] }} lookups
 * @returns {{ values: object, errors: Record<string, string> }}
 */
function readInquiry(body, lookups) {
  const errors = {};
  const type = lookups.types.find((t) => String(t.inquiry_type_id) === text(body.inquiry_type_id));
  const code = type ? type.code : null;

  const values = {
    inquiry_type_id: type ? type.inquiry_type_id : null,
    type_code: code,
    full_name: text(body.full_name),
    email: text(body.email),
    phone: text(body.phone) || null,
    organization: text(body.organization) || null,
    job_title: text(body.job_title) || null,
    country_code: text(body.country_code),
    region: text(body.region) || null,
    focus_area_ids: list(body.focus_area_ids).filter((id) => lookups.areas.some((a) => a.focus_area_id === id)),
    support_type_ids: list(body.support_type_ids).filter((id) => lookups.supports.some((s) => s.support_type_id === id)),
    giving_range_id: Number(text(body.giving_range_id)) || null,
    university_program: text(body.university_program) || null,
    message: text(body.message),
    newsletter: body.newsletter === 'yes',
    consent: body.consent === 'yes',
    source_page: text(body.source_page),
  };

  if (!type) errors.inquiry_type_id = 'Choose what kind of inquiry this is.';
  if (!values.full_name) errors.full_name = 'Enter your name.';
  else if (values.full_name.length > MAX.name) errors.full_name = `Keep your name under ${MAX.name} characters.`;
  // A simple shape check (something@something.something); the reply itself proves the address.
  if (!values.email) errors.email = 'Enter your email address so we can reply.';
  else if (values.email.length > MAX.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) errors.email = 'Enter an email address like name@example.com.';
  if (values.phone && values.phone.length > MAX.phone) errors.phone = `Keep the phone number under ${MAX.phone} characters.`;
  if (code && ORG_REQUIRED.includes(code) && !values.organization) errors.organization = 'Enter the name of your organization.';
  if (values.organization && values.organization.length > MAX.organization) errors.organization = 'That organization name is too long.';
  if (values.job_title && values.job_title.length > MAX.role) errors.job_title = 'Keep your role under 100 characters.';
  if (!lookups.countries.some((c) => c.country_code === values.country_code)) errors.country_code = 'Choose your country.';
  if (values.region && values.region.length > MAX.region) errors.region = 'Keep the state or province under 80 characters.';
  if (!values.focus_area_ids.length) errors.focus_area_ids = 'Choose at least one focus area.';
  if (!values.support_type_ids.length) errors.support_type_ids = 'Choose at least one type of support.';

  // Conditional fields: kept only for the types that use them, so a donor's form never
  // saves a stray university name, for example.
  if (code && GIVING_TYPES.includes(code)) {
    if (values.giving_range_id && !lookups.ranges.some((r) => r.giving_range_id === values.giving_range_id)) errors.giving_range_id = 'Choose a giving range from the list.';
  } else {
    values.giving_range_id = null;
  }
  if (code && UNIVERSITY_TYPES.includes(code)) {
    if (!values.university_program) errors.university_program = 'Enter your university and program.';
    else if (values.university_program.length > MAX.program) errors.university_program = 'Keep this under 120 characters.';
  } else {
    values.university_program = null;
  }

  if (!values.message) errors.message = 'Write a short message about how you would like to help.';
  else if (values.message.length > MAX.message) errors.message = `Keep your message under ${MAX.message} characters.`;
  if (!values.consent) errors.consent = 'Tick the box so we are allowed to contact you.';

  // Source page is captured automatically (hidden field). Only a same-site path is kept.
  if (!/^\/[^\s]{0,199}$/.test(values.source_page) || values.source_page.startsWith('//')) values.source_page = '/contact';

  return { values, errors };
}

module.exports = { readInquiry, ORG_REQUIRED, GIVING_TYPES, UNIVERSITY_TYPES };
