// Two tiny dashboard interactions: persisted theme toggle and create-link fetch.

(function () {
  var root = document.documentElement;
  var toggle = document.querySelector('[data-theme-toggle]');

  if (toggle) {
    toggle.setAttribute('aria-pressed', String(root.dataset.theme === 'dark'));
    toggle.addEventListener('click', function () {
      var next = root.dataset.theme === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      toggle.setAttribute('aria-pressed', String(next === 'dark'));
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', next === 'dark' ? '#020617' : '#F8FAFC');
      try {
        localStorage.setItem('repoint-theme', next);
      } catch {}
    });
  }

  var form = document.getElementById('create-link-form');
  if (!form) return;

  var errorBox = document.getElementById('form-error');
  var submit = form.querySelector('button[type="submit"]');
  var fields = {
    slug: document.getElementById('slug'),
    targetUrl: document.getElementById('targetUrl'),
  };
  var csrfField = form.elements._csrf;
  var csrfMeta = document.querySelector('meta[name="csrf-token"]');
  var csrfToken = csrfField ? csrfField.value : csrfMeta ? csrfMeta.getAttribute('content') : '';

  function markInvalid(field, invalid) {
    if (!field) return;
    if (invalid) {
      field.setAttribute('aria-invalid', 'true');
      field.setAttribute('aria-errormessage', 'form-error');
    } else {
      field.removeAttribute('aria-invalid');
      field.removeAttribute('aria-errormessage');
    }
  }

  // Server codes are the contract; this is the only place they become copy.
  var ERROR_COPY = {
    invalid_slug: 'Slug must be 3-40 characters of a-z, 0-9 and hyphens, with no leading or trailing hyphen.',
    reserved_slug: 'That slug is reserved. Pick another name.',
    slug_taken: 'That slug is already taken. Pick another name.',
    invalid_target: 'Target must be an http(s) URL of at most 2048 characters.',
    invalid_expires_at: 'Expiry must be an ISO-8601 timestamp with a time zone.',
    free_link_limit: 'The free plan allows one active link. Delete it or upgrade to create another.',
    rate_limited: 'Too many attempts. Try again later.'
  };

  function fieldFor(error) {
    if (error === 'invalid_slug' || error === 'reserved_slug' || error === 'slug_taken') return fields.slug;
    if (error === 'invalid_target') return fields.targetUrl;
    return null;
  }

  // Drop the invalid marker as soon as the user edits the field, so the
  // browser's :invalid styling and screen readers stop reporting it.
  Object.keys(fields).forEach(function (key) {
    var field = fields[key];
    if (field) field.addEventListener('input', function () { markInvalid(field, false); });
  });

  function showError(message, field) {
    if (field) markInvalid(field, true);
    if (errorBox) {
      // Show the live region before inserting text so assistive tech
      // announces it; then move focus to the field or the alert.
      errorBox.classList.remove('hidden');
      errorBox.setAttribute('tabindex', '-1');
      errorBox.textContent = message;
    }
    if (field) field.focus();
    else if (errorBox) errorBox.focus();
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (!errorBox || !submit) return;
    errorBox.classList.add('hidden');
    markInvalid(fields.slug, false);
    markInvalid(fields.targetUrl, false);
    submit.disabled = true;
    submit.textContent = 'Creating…';

    try {
      var payload = { targetUrl: form.elements.targetUrl.value.trim() };
      var slug = form.elements.slug.value.trim();
      if (slug) payload.slug = slug;

      var response = await fetch('/api/links', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken || '' },
        body: JSON.stringify(payload),
      });
      var result = await response.json().catch(function () {
        return {};
      });
      if (!response.ok) {
        var message =
          (result.error && ERROR_COPY[result.error]) || result.message || 'Could not create the link.';
        showError(message, fieldFor(result.error));
        return;
      }
      window.location.reload();
    } catch {
      showError('Network error - the link was not created.');
    } finally {
      submit.disabled = false;
      submit.textContent = 'Create link';
    }
  });
})();
