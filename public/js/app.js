// Two tiny dashboard interactions: persisted theme toggle and create-link fetch.

(function () {
  var root = document.documentElement;
  var toggle = document.querySelector('[data-theme-toggle]');

  if (toggle) {
    toggle.addEventListener('click', function () {
      var next = root.dataset.theme === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', next === 'dark' ? '#0B0C0F' : '#FBFBFA');
      try {
        localStorage.setItem('repoint-theme', next);
      } catch {}
    });
  }

  var form = document.getElementById('create-link-form');
  if (!form) return;

  var errorBox = document.getElementById('form-error');
  var submit = form.querySelector('button[type="submit"]');

  function showError(message) {
    if (!errorBox) return;
    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
    errorBox.setAttribute('tabindex', '-1');
    errorBox.focus();
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (!errorBox || !submit) return;
    errorBox.classList.add('hidden');
    submit.disabled = true;
    submit.textContent = 'Creating…';

    try {
      var response = await fetch('/api/links', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          slug: form.elements.slug.value.trim(),
          targetUrl: form.elements.targetUrl.value.trim(),
        }),
      });
      var payload = await response.json().catch(function () {
        return {};
      });
      if (!response.ok) {
        showError(payload.message || 'Could not create the link.');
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
