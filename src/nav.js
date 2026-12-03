// Public navigation follows the Loose PRD: Home carries the work story, About groups
// history and accountability, and Get involved is the primary action. The logo also
// links home, but the explicit Home item makes that destination easy to spot.
// No donate button: donations are out of scope for this prototype.
module.exports = [
  { href: '/', label: 'Home', built: true },
  { href: '/about', label: 'About', built: true },
  { href: '/businesses', label: 'Businesses', built: false },
  { href: '/impact-map', label: 'Impact map', built: false },
  { href: '/privacy', label: 'Privacy', built: false, footerOnly: true },
  { href: '/get-involved', label: 'Get involved', built: true, isAction: true },
];
