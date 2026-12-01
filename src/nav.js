// One list of site pages for the header and footer. `built` controls whether a link is
// shown: visitors should never be sent to a page that only says "coming soon".
// When a teammate finishes a page, flip its flag to true and it appears everywhere.
// The placeholder routes stay reachable by URL either way (routes/public.js).
module.exports = [
  { href: '/about', label: 'About', built: false },
  { href: '/our-work', label: 'Our work', built: false },
  { href: '/businesses', label: 'Businesses', built: false },
  { href: '/accountability', label: 'Where the money goes', built: false },
  { href: '/impact-map', label: 'Impact map', built: false },
  { href: '/privacy', label: 'Privacy', built: false, footerOnly: true },
  // The inquiry flow: /contact and /get-involved both lead to the inquiry form.
  { href: '/contact', label: 'Contact', built: true },
  { href: '/get-involved', label: 'Get involved', built: true, isAction: true },
];
