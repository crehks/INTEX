// Admin navigation (the sidebar). Each item's role comes from src/access.js, the same
// value its route passes to requireRole, so the menu always matches what the server
// allows. Hiding a link is a courtesy, not the security: the route's own requireRole
// check is what refuses access.
//
// Design overhaul 2026-12-01 (team notes): a sidebar instead of a top bar, tabs for each
// task type, and a count beside an item when work is waiting (`badge` names a key in
// res.locals.navCounts). Items with built: false open the shared "not built yet" page.
const { ACCESS } = require('./access');

module.exports = [
  { group: 'Overview', href: '/admin', label: 'Dashboard', minRole: ACCESS.dashboard, built: true },
  { group: 'Daily work', href: '/admin/review', label: 'Review queue', minRole: ACCESS.reviewQueue, built: true, badge: 'pendingReview' },
  { group: 'Daily work', href: '/admin/inquiries', label: 'Inquiries', minRole: ACCESS.inquiries, built: false, badge: 'overdueInquiries', badgeTone: 'late' },
  { group: 'Daily work', href: '/admin/crm', label: 'Lite CRM', minRole: ACCESS.crm, built: false },
  { group: 'Public site', href: '/admin/updates', label: 'Updates and results', minRole: ACCESS.content, built: false },
  { group: 'Public site', href: '/admin/photos', label: 'Photos and consent', minRole: ACCESS.photosConsent, built: false },
  { group: 'Admin only', href: '/admin/export', label: 'CRM export', minRole: ACCESS.crmExport, built: false },
  { group: 'Admin only', href: '/admin/users', label: 'Staff accounts', minRole: ACCESS.staffAccounts, built: false },
  { group: 'Field', href: '/field', label: 'Field app', minRole: ACCESS.fieldApp, built: true },
];
