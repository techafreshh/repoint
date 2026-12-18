// Progressive enhancement for the analytics filter form: the plain GET form
// already works, so this only adds the loading/disabled state before it
// navigates. Values are read before any control is disabled.
(function () {
  var form = document.querySelector('[data-analytics-filters]');
  if (!form) return;

  var loading = document.getElementById('analytics-loading');
  var section = document.getElementById('analytics');
  var action = form.getAttribute('action') || window.location.pathname;

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var params = new URLSearchParams();
    new FormData(form).forEach(function (value, key) {
      if (String(value) !== '') params.append(key, String(value));
    });
    var base = action.split('#')[0];
    var query = params.toString();
    var url = base + (query ? '?' + query : '') + '#analytics';

    form.querySelectorAll('input, select, button').forEach(function (control) {
      control.disabled = true;
    });
    form.setAttribute('aria-busy', 'true');
    if (loading) loading.classList.remove('hidden');
    if (section) section.setAttribute('aria-busy', 'true');
    window.location.assign(url);
  });

  // The browser may restore this page from the back/forward cache after the
  // navigation: re-enable the controls it captured mid-submit.
  window.addEventListener('pageshow', function (event) {
    if (!event.persisted) return;
    form.querySelectorAll('input, select, button').forEach(function (control) {
      control.disabled = false;
    });
    form.removeAttribute('aria-busy');
    if (loading) loading.classList.add('hidden');
    if (section) section.setAttribute('aria-busy', 'false');
  });
})();
