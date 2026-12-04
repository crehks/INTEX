// One list of site pages for the header and footer. `built` controls whether a link shows, so visitors aren't sent to a "coming soon" page.
// Home carries the work story, About groups history and partners, and "Get involved" is the one highlighted action. `footerOnly` links appear in the footer, not the header. No donate button: donations are out of scope.
module.exports = [
  { href: '/', label: 'Home', built: true },
  { href: '/about', label: 'About', built: true },
  { href: '/updates', label: 'Updates', built: true },
  { href: '/businesses', label: 'Businesses', built: false },
  { href: '/impact-map', label: 'Impact map', built: false },
  { href: '/contact', label: 'Contact', built: true, footerOnly: true },
  { href: '/accountability', label: 'Funding and accountability', built: true, footerOnly: true },
  { href: '/privacy', label: 'Privacy', built: true, footerOnly: true },
  { href: '/get-involved', label: 'Get involved', built: true, isAction: true },
];
