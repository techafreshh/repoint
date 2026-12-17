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

  function fieldFor(error) {
    if (error === 'invalid_slug' || error === 'slug_taken') return fields.slug;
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
    if (field) {
      markInvalid(field, true);
      field.focus();
    }
    if (!errorBox) return;
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
    errorBox.setAttribute('tabindex', '-1');
    if (!field) errorBox.focus();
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
      var response = await fetch('/api/links', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken || '' },
        body: JSON.stringify({
          slug: form.elements.slug.value.trim(),
          targetUrl: form.elements.targetUrl.value.trim(),
        }),
      });
      var payload = await response.json().catch(function () {
        return {};
      });
      if (!response.ok) {
        showError(payload.message || 'Could not create the link.', fieldFor(payload.error));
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
