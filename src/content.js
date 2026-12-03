// Public-site copy and photo choices that are not in the database yet.
//
// Client source notes for this copy:
//   [profile]  "Company Profile" PDF (vision, mission, values, programs, oversight, contact)
//   [founders] "SRCA Founders Bio" (Corey and Janis Lindley)
//   [slides]   "Solomon Rise & Care - BYU IS Students" slides (focus areas, partners), as
//              summarised in INTEX/HANDOFF.md "Client clarifications"
// Homepage focus-area names, summaries, and cover-photo choices live here so the
// public cards stay coherent. Programs and approved headline numbers come from the
// database; this file also supplies the longer explanatory text and photo galleries.
// When the CMS (site management) is built, these blocks move into content_item rows.
//
// Photos: client-supplied, resized with GPS/EXIF stripped. A small 480 px option keeps
// single-density mobile downloads lighter; 800/1600 files serve larger screens. `w`/`h`
// reserve the right space before each image loads. The larger files keep their true
// widths in `srcset`, since some portrait source images are narrower than 1600 px.

const photo = (name, alt, w, h, largeWidth = 1600) => ({
  src: `/img/photos/${name}-800.jpg`,
  mobileSrc: `/img/photos/optimized/${name}-480.jpg`,
  srcset: `/img/photos/${name}-800.jpg ${w}w, /img/photos/${name}-1600.jpg ${largeWidth}w`,
  alt,
  w,
  h,
});

const photos = {
  communityBeach: photo('community-beach', 'SR&C founders Corey and Janis Lindley on a beach with a large group of families and children', 800, 600),
  foundersTank: photo('founders-water-tank', 'Corey and Janis Lindley with a family and children in front of a new water tank', 800, 1067, 1536),
  village: photo('village-waterfront', 'A waterfront village with a wooden pier and houses among palm trees', 800, 600),
  classroom: photo('education-classroom', 'Children in green school uniforms sitting at desks in a classroom', 800, 600),
  students: photo('education-students', 'A large group of smiling schoolchildren in green and blue uniforms', 800, 600),
  washStation: photo('wash-station', 'A finished WASH station: a large blue water tank feeding a concrete washing sink beside a house', 800, 1067, 1536),
  sink: photo('wash-sink', 'A newly built concrete washing sink outside a home, with a child standing behind it', 800, 600),
  tankFamily: photo('wash-tank-family', 'Two women standing in front of a new water tank and sink', 800, 600),
  tankChildren: photo('wash-tank-children', 'Children gathered in front of a new blue water tank', 800, 1067, 1536),
  tankBase: photo('wash-tank-base', 'A finished water tank on a concrete block base beside a teal hut', 800, 1067),
  homeAfter: photo('home-after', 'A repaired home on stilts with a blue wall and a new red veranda', 800, 600, 960),
  homeBefore: photo('home-before', 'The same family home before repair: a structure of rusted corrugated iron', 800, 600),
  homeFrame: photo('home-frame', 'The timber frame of a new house going up among banana trees', 800, 1067, 1536),
  homeRebuild: photo('home-rebuild', 'A woman standing inside the timber frame of her home as it is rebuilt', 800, 1067),
  crewSite: photo('crew-wash-site', 'An SR&C building crew in work shirts posing at a finished WASH site', 800, 600),
  crewTank: photo('crew-tank-build', 'A local crew standing in front of a water tank they are installing', 800, 1067, 1536),
  crewConcrete: photo('crew-concrete', 'Crew members pouring and finishing concrete for a tank base', 800, 1067),
  crewHillside: photo('crew-hillside', 'A crew carrying a large water tank up a steep hillside', 800, 1422, 1152),
  businessClass: photo('business-class', 'Women seated around a table during a small-business class', 800, 600),
  officeTeam: photo('office-team', 'The SR&C office team in Honiara, standing and seated together', 800, 600),
  fieldOfficers: photo('field-officers', 'Two SR&C field officers in matching polo shirts', 800, 1067, 1536),
};

// The three focus areas, keyed by focus_area.slug. `figures` names which Q1 headline
// labels belong to each area, so the expanded panel shows that area's own numbers.
const focusAreas = {
  education: {
    name: 'Education',
    blurb: 'School fees, supplies, uniforms and mentoring help children stay in school.',
    cover: photos.classroom,
    body: [
      { title: 'School fees', text: 'SR&C is an authorized provider of Church P-13 education funds for tuition.' },
      { title: 'Essentials and mentoring', text: 'Uniforms, books and school supplies go to families in genuine need. Students receive mentoring and, where possible, support toward higher education and vocational training.' },
    ],
    figures: ['Children in school'],
    photos: [],
    ask: { label: 'Support a student', type: 'donor' },
  },
  'clean-water-shelter': {
    name: 'Clean water & safer homes',
    blurb: 'Local crews build water facilities and complete home repairs.',
    cover: photos.tankFamily,
    body: [
      { title: 'Water and hygiene', text: 'A WASH station brings a water tank, toilet, shower and sink together at a family home.' },
      { title: 'Safer homes', text: 'Support can include home repairs or rebuilding. Food support is available to widows and single mothers.' },
    ],
    figures: ['WASH stations', 'People served', 'Food support recipients'],
    photos: [photos.washStation],
    beforeAfter: { before: photos.homeBefore, after: photos.homeAfter },
    ask: { label: 'Ask about water support', type: 'donor' },
  },
  'job-creation': {
    name: 'Local jobs',
    blurb: 'Project crews earn paid work while building for families.',
    cover: photos.homeFrame,
    body: [
      { title: 'Local jobs today', text: 'Solomon Islander crews build water stations and repair homes through projects that serve families.' },
      { title: 'Building what comes next', text: 'Planned SR&C business pilots include a cafe and shave-ice shop run by a women\'s team, farming and gardens. A HER Project with World Vision is a possible partnership.' },
    ],
    figures: ['Local employees'],
    photos: [photos.crewTank],
    ask: { label: 'Partner as a business', type: 'business' },
  },
};

const organization = {
  name: 'Solomon Rise & Care Association',
  short: 'SR&C',
  motto: 'Rising together, caring forever',
  vision: 'To uplift families in the Solomon Islands by bridging the gap between need and opportunity, empowering lives of dignity, faith and self-reliance.',
  legal: 'A registered charitable trust in the Solomon Islands (CT 134 of 2026, Charitable Trust Act).',
  values: [
    { name: 'Faith in action', text: 'Every effort is rooted in gospel-centred service.' },
    { name: 'Compassion', text: 'We listen with empathy and act with respect.' },
    { name: 'Integrity', text: 'Honesty and accountability guide every decision.' },
    { name: 'Self-reliance', text: 'We build each family\'s capacity to sustain its own progress.' },
    { name: 'Family-centred support', text: 'Strong families are the foundation of strong communities.' },
  ],
  howItWorks: [
    { label: 'Identify', title: 'Local leaders find the need', text: 'Referrals from community and Church leaders help direct support to families.' },
    { label: 'Build', title: 'Local crews do the work', text: 'Solomon Islander teams build water facilities and repair homes.' },
    { label: 'Review', title: 'Staff check the records', text: 'Field entries and expenses are reviewed before results are shared.' },
  ],
  workSnapshots: [
    { label: 'Education', title: 'Kindergarten through Grade 7', text: 'Education support can include fees, uniforms, books, supplies and mentoring, with help toward further study where possible.', photo: photos.students },
    { label: 'Water & hygiene', title: 'A station at the family home', text: 'Each WASH station brings together a water tank, toilet, shower and sink.', photo: photos.sink },
    { label: 'Local employment', title: 'The work creates jobs, too', text: 'Solomon Islander crews build water stations and repair homes, connecting family support with local employment.', photo: photos.crewSite },
  ],
  founders: {
    names: 'Corey and Janis Lindley',
    text: [
      'Corey and Janis founded SR&C, with Solomon Islander partners, after an 18-month mission for The Church of Jesus Christ of Latter-day Saints in the Solomon Islands. They continue to fund its work.',
      'Corey built his career scaling businesses in the wellness industry, as CFO of Nu Skin Enterprises and CFO and CEO of doTERRA International. Janis founded and supports several charities, including Bridle Up Hope Mapleton.',
    ],
  },
  partners: [
    { name: 'The Lindley family', role: 'Founding funders' },
    { name: 'Orchard Charities', role: 'Funder' },
    { name: 'The Church of Jesus Christ of Latter-day Saints', role: 'Guidance and P-13 education funds' },
    { name: 'BYU Pathway', role: 'Education mentoring' },
    { name: 'World Vision', role: 'Possible HER Project partner' },
  ],
  oversight: [
    { title: 'Cash-based accounting', text: 'Money is recorded when it is actually received or spent.' },
    { title: 'Monthly reports', text: 'Sent to donors and to Solomon Islands authorities every month.' },
    { title: 'Every expense approved', text: 'All spending is reviewed and approved for responsible stewardship.' },
  ],
  office: {
    address: ['Unit F, ACE Compound', 'Kukum Highway, Honiara', 'Solomon Islands'],
    postal: 'PO Box 739, Honiara',
    phones: ['+677 715 0132', '+677 756 6868'],
    email: 'solomonriseandcare@gmail.com',
  },
};

// Get involved: three paths (brief), each ending at the inquiry form with the type
// already chosen. `type` is an inquiry_type.code from the database.
const paths = [
  {
    key: 'donors',
    title: 'Donors & funders',
    lead: 'Interested in giving? Talk with our team about how support can help families.',
    type: 'donor',
    photo: photos.tankChildren,
  },
  {
    key: 'universities',
    title: 'Universities',
    lead: 'Ask about mentoring or other ways your university can support SR&C’s work.',
    type: 'university',
    photo: photos.businessClass,
  },
  {
    key: 'businesses',
    title: 'Businesses',
    lead: 'Explore how your business could support local jobs through skills, supplies or a future SR&C business pilot.',
    type: 'business',
    photo: photos.crewConcrete,
  },
];

module.exports = { photos, focusAreas, organization, paths };
