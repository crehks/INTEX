// One list of site pages for the header and footer. `built` controls whether a link shows, so visitors aren't sent to a "coming soon" page.
// Home is one long scroll, so Our work, About and Where the money goes are sections of Home; the separate routes stay hidden placeholders.
// "Get involved" is the one highlighted action. No donate button: donations are out of scope.
module.exports = [
  { href: '/#our-work', label: 'Our work', built: true, section: 'our-work' },
  { href: '/#about', label: 'About', built: true, section: 'about' },
  { href: '/#accountability', label: 'Where the money goes', built: true, section: 'accountability' },
  { href: '/updates', label: 'Updates', built: true },
  { href: '/contact', label: 'Contact', built: true },
  { href: '/businesses', label: 'Businesses', built: false },
  { href: '/impact-map', label: 'Impact map', built: false },
  { href: '/privacy', label: 'Privacy', built: true, footerOnly: true },
  { href: '/get-involved', label: 'Get involved', built: true, isAction: true },
];
