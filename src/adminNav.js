// Admin sidebar. Each item's role comes from src/access.js, the same value its route uses, so the menu matches what the server allows.
// Hiding a link is a courtesy; the route's own role check is the security. `badge` names a count in res.locals.navCounts; built: false opens the shared placeholder page.
const { ACCESS } = require('./access');

module.exports = [
  { group: 'Overview', href: '/admin', label: 'Dashboard', minRole: ACCESS.dashboard, built: true },
  { group: 'Daily work', href: '/admin/review', label: 'Review queue', minRole: ACCESS.reviewQueue, built: true, badge: 'pendingReview' },
  { group: 'Daily work', href: '/admin/inquiries', label: 'Inquiries', minRole: ACCESS.inquiries, built: true, badge: 'overdueInquiries', badgeTone: 'late' },
  { group: 'Daily work', href: '/admin/crm', label: 'Lite CRM', minRole: ACCESS.crm, built: true },
  { group: 'Public site', href: '/admin/updates', label: 'Updates and results', minRole: ACCESS.content, built: true },
  { group: 'Public site', href: '/admin/partners', label: 'Public partners', minRole: ACCESS.partnerManagement, built: true },
  { group: 'Public site', href: '/admin/photos', label: 'Photos and consent', minRole: ACCESS.photosConsent, built: true },
  { group: 'Admin only', href: '/admin/export', label: 'CRM export', minRole: ACCESS.crmExport, built: true },
  { group: 'Admin only', href: '/admin/users', label: 'Staff accounts', minRole: ACCESS.staffAccounts, built: true },
  { group: 'Field', href: '/field', label: 'Field app', minRole: ACCESS.fieldApp, built: true },
];
