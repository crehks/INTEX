// Admin navigation. Each item names the lowest role that may use it, matching the
// requireRole rule on its route (routes/admin.js, routes/field.js), and the admin layout
// shows only the items the signed-in user's role allows. Hiding a link is a courtesy,
// not the security: the route's own requireRole check is what actually refuses access.
module.exports = [
  { href: '/admin', label: 'Dashboard', minRole: 'viewer' },
  { href: '/field', label: 'Field app', minRole: 'viewer' },
  { href: '/admin/review', label: 'Review queue', minRole: 'editor' },
  { href: '/admin/export', label: 'CRM export', minRole: 'admin' },
  { href: '/admin/users', label: 'Staff accounts', minRole: 'admin' },
];
