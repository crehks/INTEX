// Public site script (progressive enhancement: pages work without it). Loaded in <head> so the "js" class is set before first paint,
// and kept as a file so the strict CSP can forbid inline code. Plain DOM as in IS 403.
document.documentElement.classList.add('js');

document.addEventListener('DOMContentLoaded', function () {
  // Mobile menu: phones get a compact "Menu" button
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
    // Choosing a link closes the menu.
    nav.addEventListener('click', function (event) {
      if (event.target.closest('a')) setOpen(false);
    });
    // Escape closes the menu and returns focus to the button.
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
        setOpen(false);
        toggle.focus();
      }
    });
  }

  // Open a focus area when a link points at it
  // The focus areas are <details> blocks; opening the matching one means a visitor arriving from a "See the work" link lands on content, not a closed summary.
  function openTarget() {
    var id = window.location.hash.slice(1);
    if (!id) return;
    var target = document.getElementById(id);
    if (target && target.tagName === 'DETAILS') target.open = true;
  }
  window.addEventListener('hashchange', openTarget);
  openTarget();
});
