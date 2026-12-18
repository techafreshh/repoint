// Create-link form behavior: map server error codes back to their fields,
// keep the typed values, disable the submit while pending, reload on success.
(function () {
  var form = document.getElementById('create-link-form');
  if (!form) return;

  var submit = document.getElementById('create-submit');
  var formError = document.getElementById('form-error');
  var loading = document.getElementById('links-loading');
  var region = document.getElementById('links-region');
  var csrfField = form.elements._csrf;
  var csrfMeta = document.querySelector('meta[name="csrf-token"]');
  var csrfToken = csrfField ? csrfField.value : csrfMeta ? csrfMeta.getAttribute('content') : '';

  var fields = {
    slug: { input: document.getElementById('slug'), error: document.getElementById('slug-error') },
    targetUrl: { input: document.getElementById('targetUrl'), error: document.getElementById('target-error') },
    expiresAt: { input: document.getElementById('expiresAt'), error: document.getElementById('expires-error') },
  };

  // Server codes are the contract; this is the only place they become copy.
  var ERROR_COPY = {
    invalid_slug: 'Slug must be 3-40 characters of a-z, 0-9 and hyphens, with no leading or trailing hyphen.',
    reserved_slug: 'That slug is reserved. Pick another name.',
    slug_taken: 'That slug is already taken. Pick another name.',
    invalid_target: 'Target must be an http(s) URL of at most 2048 characters.',
    invalid_expiry: 'Expiry must be a valid UTC date and time in the future.',
    free_link_limit: 'The free plan link limit is reached. Delete a link or upgrade to create another.',
    rate_limited: 'Too many attempts. Try again later.',
  };

  var FIELD_FOR = {
    invalid_slug: 'slug',
    reserved_slug: 'slug',
    slug_taken: 'slug',
    invalid_target: 'targetUrl',
    invalid_expiry: 'expiresAt',
  };

  // datetime-local is zone-less; the product treats its value as UTC, so append
  // the missing seconds and Z instead of letting Date guess the browser zone.
  function toUtcIso(value) {
    if (!value) return '';
    var iso = (value.length === 16 ? value + ':00' : value) + 'Z';
    var date = new Date(iso);
    return isNaN(date.getTime()) ? '' : date.toISOString();
  }

  var expiresInput = fields.expiresAt.input;
  if (expiresInput) expiresInput.min = new Date().toISOString().slice(0, 16);

  function clearField(name) {
    var field = fields[name];
    if (!field || !field.input) return;
    field.input.removeAttribute('aria-invalid');
    field.input.removeAttribute('aria-errormessage');
    if (field.error) {
      field.error.classList.add('hidden');
      field.error.textContent = '';
    }
  }

  function clearFormError() {
    if (!formError) return;
    formError.classList.add('hidden');
    formError.textContent = '';
  }

  function showFieldError(name, code) {
    var field = fields[name];
    if (!field || !field.input) return null;
    field.input.setAttribute('aria-invalid', 'true');
    if (field.error) {
      field.error.textContent = '';
      var codeEl = document.createElement('span');
      codeEl.className = 'font-mono';
      codeEl.setAttribute('data-error-code', '');
      codeEl.textContent = code;
      var messageEl = document.createElement('span');
      messageEl.setAttribute('data-error-message', '');
      messageEl.textContent = ' ' + (ERROR_COPY[code] || 'Check this value.');
      field.error.append(codeEl, messageEl);
      field.error.classList.remove('hidden');
      field.input.setAttribute('aria-errormessage', field.error.id);
    }
    return field.input;
  }

  function showFormError(code) {
    if (!formError) return;
    var copy = ERROR_COPY[code] || 'Could not create the link. Try again.';
    formError.textContent = code ? code + ' - ' + copy : copy;
    formError.classList.remove('hidden');
    formError.setAttribute('tabindex', '-1');
    formError.focus();
  }

  function setPending(pending) {
    if (submit) {
      submit.disabled = pending;
      submit.textContent = pending ? 'Creating…' : 'Create link';
      if (pending) submit.setAttribute('aria-busy', 'true');
      else submit.removeAttribute('aria-busy');
    }
    if (loading) loading.classList.toggle('hidden', !pending);
    if (region) region.setAttribute('aria-busy', String(pending));
  }

  Object.keys(fields).forEach(function (name) {
    var field = fields[name];
    if (field.input) {
      field.input.addEventListener('input', function () {
        clearField(name);
      });
    }
  });

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (!submit) return;

    Object.keys(fields).forEach(clearField);
    clearFormError();
    setPending(true);

    try {
      var payload = { targetUrl: form.elements.targetUrl.value.trim() };
      var slug = form.elements.slug.value.trim();
      if (slug) payload.slug = slug;
      var expiresAt = form.elements.expiresAt.value;
      if (expiresAt) {
        var expiresIso = toUtcIso(expiresAt);
        if (!expiresIso) {
          var expiryInput = showFieldError('expiresAt', 'invalid_expiry');
          if (expiryInput) expiryInput.focus();
          return;
        }
        payload.expiresAt = expiresIso;
      }

      var response = await fetch('/api/links', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken || '' },
        body: JSON.stringify(payload),
      });
      var result = await response.json().catch(function () {
        return {};
      });
      if (!response.ok) {
        var code = result.error || '';
        var fieldName = FIELD_FOR[code];
        var input = fieldName ? showFieldError(fieldName, code) : null;
        if (input) input.focus();
        else showFormError(code);
        return;
      }
      window.location.reload();
    } catch {
      showFormError('');
    } finally {
      setPending(false);
    }
  });
})();
