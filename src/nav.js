// One list of site pages for the header and footer. `built` controls whether a link is
// shown: visitors should never be sent to a page that only says "coming soon".
//
// Design overhaul (2026-12-01): the team chose ONE long-scroll Home over many thin
// pages, so Our work, About and Where the money goes are sections of Home (links with
// a #fragment). The separate /about, /our-work, /businesses, /accountability and
// /impact-map routes still exist as placeholders (routes/public.js) and stay hidden here.
// "Get involved" is the only highlighted action (team note: the most prominent button
// in the navigation bar). No donate button: donations are out of scope (client).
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
