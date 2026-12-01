// Admin navigation (the sidebar). Each item names the lowest role that may use it,
// matching the requireRole rule on its route (routes/admin.js, routes/field.js), and the
// admin layout shows only the items the signed-in user's role allows. Hiding a link is a
// courtesy, not the security: the route's own requireRole check is what refuses access.
//
// Design overhaul 2026-12-01 (team notes): a sidebar instead of a top bar, because the
// admin has enough tools that a top bar gets busy; tabs for each task type (manage
// inquiries, publish updates and results, the Lite CRM, photo/consent management); and
// a count beside an item when work is waiting (`badge` names a key in res.locals.navCounts).
// Items with built: false open the shared "not built yet" page, so the menu already
// shows the whole admin site without pretending those tools work.
module.exports = [
  { group: 'Overview', href: '/admin', label: 'Dashboard', minRole: 'viewer', built: true },
  { group: 'Daily work', href: '/admin/review', label: 'Review queue', minRole: 'editor', built: true, badge: 'pendingReview' },
  { group: 'Daily work', href: '/admin/inquiries', label: 'Inquiries', minRole: 'viewer', built: false, badge: 'overdueInquiries', badgeTone: 'late' },
  { group: 'Daily work', href: '/admin/crm', label: 'Lite CRM', minRole: 'viewer', built: false },
  { group: 'Public site', href: '/admin/updates', label: 'Updates and results', minRole: 'editor', built: false },
  { group: 'Public site', href: '/admin/photos', label: 'Photos and consent', minRole: 'editor', built: false },
  { group: 'Admin only', href: '/admin/export', label: 'CRM export', minRole: 'admin', built: false },
  { group: 'Admin only', href: '/admin/users', label: 'Staff accounts', minRole: 'admin', built: false },
  { group: 'Field', href: '/field', label: 'Field app', minRole: 'viewer', built: true },
];
