// Public-site copy and photo choices that are not in the database yet.
//
// Every sentence here comes from the client's own material, so nothing on the public
// site is invented:
//   [profile]  "Company Profile" PDF (vision, mission, values, programs, oversight, contact)
//   [founders] "SRCA Founders Bio" (Corey and Janis Lindley)
//   [slides]   "Solomon Rise & Care - BYU IS Students" slides (focus areas, partners), as
//              summarised in INTEX/HANDOFF.md "Client clarifications"
// Focus-area names/summaries, programs and the headline numbers still come from the
// database (routes/public.js); this file only adds the longer text and the photos.
// When the CMS (site management) is built, these blocks move into content_item rows.
//
// Photos: client-supplied, resized with GPS/EXIF stripped (INTEX/design/asset-review/
// prepare-photos.py). Each has an 800 px and 1600 px file; `w`/`h` are the 800 px
// size so the browser reserves the right space before the image loads.

const photo = (name, alt, w, h) => ({
  src: `/img/photos/${name}-800.jpg`,
  srcset: `/img/photos/${name}-800.jpg 800w, /img/photos/${name}-1600.jpg 1600w`,
  alt,
  w,
  h,
});

const photos = {
  communityBeach: photo('community-beach', 'SR&C founders Corey and Janis Lindley on a beach with a large group of families and children', 800, 600),
  foundersTank: photo('founders-water-tank', 'Corey and Janis Lindley with a family and children in front of a new water tank', 800, 1067),
  village: photo('village-waterfront', 'A waterfront village with a wooden pier and houses among palm trees', 800, 600),
  classroom: photo('education-classroom', 'Children in green school uniforms sitting at desks in a classroom', 800, 600),
  students: photo('education-students', 'A large group of smiling schoolchildren in green and blue uniforms', 800, 600),
  washStation: photo('wash-station', 'A finished WASH station: a large blue water tank feeding a concrete washing sink beside a house', 800, 1067),
  sink: photo('wash-sink', 'A newly built concrete washing sink outside a home, with a child standing behind it', 800, 600),
  bathroom: photo('wash-bathroom', 'Inside a newly built bathroom with a shower and a toilet', 800, 1067),
  tankFamily: photo('wash-tank-family', 'Two women standing in front of a new water tank and sink', 800, 600),
  tankChildren: photo('wash-tank-children', 'Children gathered in front of a new blue water tank', 800, 1067),
  tankBase: photo('wash-tank-base', 'A finished water tank on a concrete block base beside a teal hut', 800, 1067),
  homeAfter: photo('home-after', 'A repaired home on stilts with a blue wall and a new red veranda', 800, 600),
  homeBefore: photo('home-before', 'The same family home before repair: a structure of rusted corrugated iron', 800, 600),
  homeFrame: photo('home-frame', 'The timber frame of a new house going up among banana trees', 800, 1067),
  homeRebuild: photo('home-rebuild', 'A woman standing inside the timber frame of her home as it is rebuilt', 800, 1067),
  crewSite: photo('crew-wash-site', 'An SR&C building crew in work shirts posing at a finished WASH site', 800, 600),
  crewTank: photo('crew-tank-build', 'A local crew standing in front of a water tank they are installing', 800, 1067),
  crewConcrete: photo('crew-concrete', 'Crew members pouring and finishing concrete for a tank base', 800, 1067),
  crewHillside: photo('crew-hillside', 'A crew carrying a large water tank up a steep hillside', 800, 1422),
  businessClass: photo('business-class', 'Women seated around a table during a small-business class', 800, 600),
  officeTeam: photo('office-team', 'The SR&C office team in Honiara, standing and seated together', 800, 600),
  fieldOfficers: photo('field-officers', 'Two SR&C field officers in matching polo shirts', 800, 1067),
};

// The three focus areas, keyed by focus_area.slug. `figures` names which Q1 headline
// labels belong to each area, so the expanded panel shows that area's own numbers.
const focusAreas = {
  education: {
    blurb: 'Children stay in school from nursery to Form 7, with fees, uniforms, books and a mentor.',
    body: [
      'Tuition is paid in part through SR&C\'s role as an authorized provider of Church P-13 education funds, so support is channelled responsibly and fairly.',
      'Uniforms, books and school supplies go only to families in genuine need, especially those with no income. Students are mentored for academic success and spiritual growth, and helped toward higher education and vocational training where possible.',
    ],
    figures: ['Children in school'],
    photos: [photos.students, photos.classroom],
    ask: { label: 'Support a student', type: 'donor' },
  },
  'clean-water-shelter': {
    blurb: 'WASH stations, safe homes and food support, built by local SR&C crews.',
    body: [
      'A WASH station is a tank, toilet, shower and sink at a family\'s home. Clean water and good hygiene prevent disease, and every family should have safe drinking water.',
      'Homes are repaired or rebuilt for widows, the elderly and single parents, and reinforced against cyclones. Widows and single mothers also receive food support.',
    ],
    figures: ['WASH stations', 'People served', 'Food support recipients'],
    photos: [photos.washStation, photos.homeAfter, photos.sink],
    beforeAfter: { before: photos.homeBefore, after: photos.homeAfter },
    ask: { label: 'Fund a WASH station', type: 'donor' },
  },
  'job-creation': {
    blurb: 'A job first, then a business: local crews today, SR&C-owned businesses next.',
    body: [
      'After more than 600 microloans, most of the new businesses did not last. So SR&C starts with a steady job: local crews build the water stations and repair the homes, and the work itself creates employment.',
      'Next come SR&C-owned business pilots: a cafe and shave-ice shop run by a women\'s team, farming and gardens, and a possible HER Project with World Vision for menstrual health in Makira Province.',
    ],
    figures: ['Local employees'],
    photos: [photos.crewSite, photos.businessClass, photos.crewTank],
    ask: { label: 'Partner as a business', type: 'business' },
  },
};

// "See the work" photo groups (team note on Home Design 2: picture groups that lead to
// more pictures in the same category). Each opens the matching focus area on the page.
const photoGroups = [
  { title: 'Clean water', target: 'clean-water-shelter', cover: photos.tankFamily, more: [photos.bathroom, photos.tankChildren, photos.tankBase] },
  { title: 'Safe homes', target: 'clean-water-shelter', cover: photos.homeRebuild, more: [photos.homeFrame, photos.homeAfter] },
  { title: 'Classrooms', target: 'education', cover: photos.classroom, more: [photos.students] },
  { title: 'Local crews', target: 'job-creation', cover: photos.crewHillside, more: [photos.crewConcrete, photos.crewSite] },
];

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
    { title: 'Local leaders find the need', text: 'Church leaders, Relief Society sisters and ministering visits identify the families who need help most.' },
    { title: 'Local crews do the work', text: 'SR&C employs Solomon Islanders to build water stations and repair homes, so every project is also a job.' },
    { title: 'Every expense is reviewed', text: 'Cash-based accounting, every expense approved, and monthly reports to donors and authorities.' },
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
    { name: 'Orchard Charities', role: 'Main funder so far' },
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
    title: 'Donors',
    lead: 'See where help goes, and talk to a real person before you give.',
    points: ['Sponsor a student\'s school year', 'Fund a WASH station for one family', 'Help repair a widow\'s home'],
    action: 'Start a donor inquiry',
    type: 'donor',
    note: 'SR&C does not take payments online yet. A team member will reply with how to give.',
  },
  {
    key: 'universities',
    title: 'Universities',
    lead: 'Bring a student team to a real problem SR&C is working on.',
    points: ['Pick an open problem from the project board', 'Mentor students through BYU Pathway', 'Funding released at agreed milestones'],
    action: 'Start a university inquiry',
    type: 'university',
  },
  {
    key: 'businesses',
    title: 'Businesses',
    lead: 'Share skills, supplies or a supply chain with a growing local employer.',
    points: ['Advise an SR&C business pilot', 'Give in kind: tanks, tools, materials', 'Hire or train local crews'],
    action: 'Start a business inquiry',
    type: 'business',
  },
];

// University project board: open problems for student teams (brief). Shown as proposals
// until the admin rubric/milestone tools exist; applying goes through the inquiry form.
const projectBoard = [
  { title: 'A business plan for the women\'s cafe and shave-ice shop', area: 'Job creation', skills: 'Business, finance, marketing' },
  { title: 'Menstrual health lessons for the HER Project', area: 'Job creation', skills: 'Public health, education' },
  { title: 'Measuring health results from WASH stations', area: 'Clean water & shelter', skills: 'Statistics, public health' },
];

module.exports = { photos, focusAreas, photoGroups, organization, paths, projectBoard };
