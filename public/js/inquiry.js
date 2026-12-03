// Inquiry form helper (progressive enhancement). Shows only the fields that apply to the chosen type; which types use which field comes from the server's data- attributes (the lists it validates with).
// Plain DOM as in IS 403. Hidden fields keep their values and the server ignores ones that don't apply.
document.addEventListener('DOMContentLoaded', function () {
  var form = document.querySelector('[data-inquiry-form]');
  if (!form) return;
  var select = document.getElementById('inquiry_type_id');
  var rules = {
    org: form.dataset.org.split(' '),
    giving: form.dataset.giving.split(' '),
    university: form.dataset.university.split(' '),
  };

  function update() {
    var option = select.options[select.selectedIndex];
    var code = option ? option.getAttribute('data-code') : '';
    form.querySelectorAll('[data-show-for]').forEach(function (block) {
      // With no type chosen, show everything so nothing seems missing.
      block.hidden = Boolean(code) && rules[block.dataset.showFor].indexOf(code) === -1;
    });
  }
  select.addEventListener('change', update);
  update();

  // After a failed send, move focus to the error summary so screen readers hear it.
  var summary = document.getElementById('error-summary');
  if (summary) summary.focus();
});
