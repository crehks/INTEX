// Inquiry form helper (progressive enhancement; the form works without it).
// Shows only the fields that apply to the chosen inquiry type: Organization for funders,
// universities and businesses; Giving range for donors and funders; University and
// program for universities. Which types use which field comes from the server
// (data-org / data-giving / data-university on the form), the same lists it validates.
// Plain DOM as in IS 403 class code. Hidden fields keep their values, and the server
// ignores fields that do not apply, so switching type back and forth loses nothing.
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
      // With no type chosen yet, show everything, so nothing appears to be missing.
      block.hidden = Boolean(code) && rules[block.dataset.showFor].indexOf(code) === -1;
    });
  }
  select.addEventListener('change', update);
  update();

  // After a failed send, move focus to the error summary so screen readers hear it.
  var summary = document.getElementById('error-summary');
  if (summary) summary.focus();
});
