// Public site script (progressive enhancement: every page works without it).
// Loaded in <head> without defer so the "js" class is set before first paint (no menu
// flash), and kept as a file rather than inline script so the strict CSP can forbid
// inline code. Plain DOM (querySelector, addEventListener), as in IS 403 class code.
document.documentElement.classList.add('js');

document.addEventListener('DOMContentLoaded', function () {
  // ---- Mobile menu: phones get a compact "Menu" button ----
  var toggle = document.querySelector('[data-nav-toggle]');
  var nav = document.getElementById('site-nav');
  if (toggle && nav) {
    var setOpen = function (open) {
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      nav.setAttribute('data-collapsed', String(!open));
    };
    setOpen(false);
    toggle.addEventListener('click', function () {
      setOpen(toggle.getAttribute('aria-expanded') !== 'true');
    });
    // Choosing a link (often a #section on the same page) closes the menu.
    nav.addEventListener('click', function (event) {
      if (event.target.closest('a')) setOpen(false);
    });
    // Escape closes the open menu and returns focus to the button.
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
        setOpen(false);
        toggle.focus();
      }
    });
  }

  // ---- Open a focus area when a link points at it ----
  // The three focus areas are <details> blocks (team note: short blurbs that expand).
  // A "See the work" photo group links to #education etc.; opening the matching
  // <details> means the visitor lands on the photos and text, not a closed summary.
  function openTarget() {
    var id = window.location.hash.slice(1);
    if (!id) return;
    var target = document.getElementById(id);
    if (target && target.tagName === 'DETAILS') target.open = true;
  }
  window.addEventListener('hashchange', openTarget);
  openTarget();
});
