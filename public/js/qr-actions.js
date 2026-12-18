// Progressive enhancement for the QR download actions: the anchors already
// download without JS; this only adds the busy state, the blob download and
// one shared failure toast. No Preline plugin and no inline script.
(function () {
  var groups = document.querySelectorAll('[data-qr-actions]');
  if (!groups.length) return;
  if (!window.fetch || !window.URL || !URL.createObjectURL) return;

  var TOAST_MS = 4000;
  var toast = document.createElement('div');
  toast.setAttribute('role', 'alert');
  toast.setAttribute('aria-atomic', 'true');
  toast.setAttribute('data-qr-toast', '');
  toast.className =
    'alert alert-danger fixed right-4 bottom-4 z-50 hidden max-w-[calc(100vw-2rem)] shadow-menu';
  document.body.appendChild(toast);
  var toastTimer = null;

  function showToast() {
    toast.textContent = 'QR failed';
    toast.classList.remove('hidden');
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.add('hidden');
    }, TOAST_MS);
  }

  function controls(group) {
    return group.querySelectorAll('[data-qr-download]');
  }

  function setBusy(group, busy, active) {
    controls(group).forEach(function (control) {
      if (busy) {
        control.setAttribute('aria-disabled', 'true');
        control.classList.add('pointer-events-none', 'opacity-60');
      } else {
        control.removeAttribute('aria-disabled');
        control.classList.remove('pointer-events-none', 'opacity-60');
      }
    });
    if (!active) return;
    if (busy) active.setAttribute('aria-busy', 'true');
    else active.removeAttribute('aria-busy');
  }

  function saveBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    // Revoking immediately can cancel the download in some browsers.
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function onClick(event) {
    var control = event.currentTarget;
    var group = control.closest('[data-qr-actions]');
    if (!group) return;
    event.preventDefault();
    // aria-disabled does not stop keyboard activation, so the guard is explicit.
    if (group.getAttribute('data-qr-busy') === 'true') return;
    group.setAttribute('data-qr-busy', 'true');
    setBusy(group, true, control);
    window
      .fetch(control.getAttribute('href'), { credentials: 'same-origin' })
      .then(function (response) {
        if (!response.ok) throw new Error('QR request failed');
        return response.blob();
      })
      .then(function (blob) {
        saveBlob(blob, control.getAttribute('download') || 'qr');
      })
      .catch(function () {
        showToast();
      })
      .finally(function () {
        group.removeAttribute('data-qr-busy');
        setBusy(group, false, control);
      });
  }

  groups.forEach(function (group) {
    controls(group).forEach(function (control) {
      control.addEventListener('click', onClick);
    });
  });
})();
