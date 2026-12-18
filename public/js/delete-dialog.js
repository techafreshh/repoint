// Delete-link dialog: the native <dialog> supplies focus trapping, Escape and
// the top layer; this script owns the type-the-slug confirmation and the request.
(function () {
  var dialog = document.getElementById('delete-dialog');
  if (!dialog) return;

  var form = document.getElementById('delete-form');
  var openButton = document.getElementById('delete-open');
  var closeButton = document.getElementById('delete-close');
  var cancelButton = document.getElementById('delete-cancel');
  var input = document.getElementById('delete-confirm-slug');
  var confirmButton = document.getElementById('delete-confirm');
  var errorBox = document.getElementById('delete-error');
  var csrfField = form ? form.elements._csrf : null;
  var slug = dialog.getAttribute('data-slug') || '';
  var pending = false;

  var ERROR_COPY = {
    csrf: 'The page expired. Reload it and try again.',
    forbidden: 'You can only delete links you own.',
    not_found: 'This link no longer exists.',
    gone: 'This link was already deleted.',
    unauthorized: 'Your session expired. Reload the page and sign in again.',
    network_error: 'Check your connection and try again.',
  };

  function clearError() {
    if (!errorBox) return;
    errorBox.classList.add('hidden');
    errorBox.textContent = '';
  }

  function showError(code) {
    if (!errorBox) return;
    errorBox.textContent = 'Delete failed';
    var detail = document.createElement('span');
    detail.textContent = ' - ' + (ERROR_COPY[code] || 'Try again.');
    errorBox.appendChild(detail);
    errorBox.classList.remove('hidden');
    errorBox.setAttribute('tabindex', '-1');
    errorBox.focus();
  }

  function syncConfirm() {
    if (!confirmButton) return;
    confirmButton.disabled = pending || !input || input.value.trim() !== slug;
  }

  function setPending(next) {
    pending = next;
    if (form) form.setAttribute('aria-busy', String(next));
    if (input) input.disabled = next;
    if (confirmButton) confirmButton.textContent = next ? 'Deleting…' : 'Delete link';
    syncConfirm();
  }

  if (openButton) {
    openButton.addEventListener('click', function () {
      clearError();
      if (input) input.value = '';
      syncConfirm();
      dialog.showModal();
      if (input) input.focus();
    });
  }

  [closeButton, cancelButton].forEach(function (button) {
    if (button) button.addEventListener('click', function () { dialog.close(); });
  });

  if (input) input.addEventListener('input', function () { clearError(); syncConfirm(); });

  // Closing resets the dialog so a reopened one never shows stale state.
  dialog.addEventListener('close', function () {
    clearError();
    if (input) input.value = '';
    setPending(false);
  });

  // A request in flight must not be dismissed by Escape.
  dialog.addEventListener('cancel', function (event) {
    if (pending) event.preventDefault();
  });

  if (!form) return;
  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (pending || !confirmButton || confirmButton.disabled) return;

    clearError();
    setPending(true);

    try {
      var response = await fetch('/api/links/' + encodeURIComponent(slug), {
        method: 'DELETE',
        headers: { 'x-csrf-token': csrfField ? csrfField.value : '' },
      });
      if (response.status === 204) {
        window.location.assign('/dashboard');
        return;
      }
      var result = await response.json().catch(function () { return {}; });
      showError(result.error || 'unknown_error');
    } catch {
      showError('network_error');
    } finally {
      setPending(false);
    }
  });
})();
