// Progressive enhancement for any filter form marked [data-filter-form]: the
// plain GET form already works, so this only adds the busy/loading state before
// it navigates. Values are read before any control is disabled.
(function () {
  var forms = document.querySelectorAll('[data-filter-form]');
  if (!forms.length) return;

  function target(form, name) {
    return document.getElementById(form.getAttribute(name) || '');
  }

  function onSubmit(event) {
    var form = event.currentTarget;
    event.preventDefault();
    var params = new URLSearchParams();
    new FormData(form).forEach(function (value, key) {
      if (String(value) !== '') params.append(key, String(value));
    });
    var action = form.getAttribute('action') || window.location.pathname;
    var base = action.split('#')[0];
    var hash = form.getAttribute('data-filter-hash') || '';
    var query = params.toString();
    var url = base + (query ? '?' + query : '') + hash;

    form.querySelectorAll('input, select, button').forEach(function (control) {
      control.disabled = true;
    });
    form.setAttribute('aria-busy', 'true');
    var loading = target(form, 'data-filter-loading');
    var section = target(form, 'data-filter-section');
    if (loading) loading.classList.remove('hidden');
    if (section) section.setAttribute('aria-busy', 'true');
    window.location.assign(url);
  }

  // The browser may restore this page from the back/forward cache after the
  // navigation: re-enable the controls it captured mid-submit.
  function onPageShow(event) {
    if (!event.persisted) return;
    forms.forEach(function (form) {
      form.querySelectorAll('input, select, button').forEach(function (control) {
        control.disabled = false;
      });
      form.removeAttribute('aria-busy');
      var loading = target(form, 'data-filter-loading');
      var section = target(form, 'data-filter-section');
      if (loading) loading.classList.add('hidden');
      if (section) section.setAttribute('aria-busy', 'false');
    });
  }

  forms.forEach(function (form) {
    form.addEventListener('submit', onSubmit);
  });
  window.addEventListener('pageshow', onPageShow);
})();
