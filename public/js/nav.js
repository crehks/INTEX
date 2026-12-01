// Mobile menu toggle (progressive enhancement). Without JavaScript the full menu is
// simply shown; with it, phones get a compact "Menu" button. Loaded in <head>
// without defer so the "js" class is set before first paint (no menu flash), and
// kept as a file rather than inline script so the strict CSP can forbid inline code.
document.documentElement.classList.add('js');

document.addEventListener('DOMContentLoaded', function () {
  var toggle = document.querySelector('[data-nav-toggle]');
  var nav = document.getElementById('site-nav');
  if (!toggle || !nav) return;

  function setOpen(open) {
    toggle.setAttribute('aria-expanded', String(open));
    nav.setAttribute('data-collapsed', String(!open));
  }

  setOpen(false);
  toggle.addEventListener('click', function () {
    setOpen(toggle.getAttribute('aria-expanded') !== 'true');
  });

  // Escape closes the open menu and returns focus to the button.
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
      toggle.focus();
    }
  });
});
