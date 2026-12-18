// Repoint form behavior: PATCH the target through the issue #9 API, turn a 422
// health result into an explicit confirmation, and switch to the limit state.
(function () {
  var form = document.getElementById('repoint-form');
  if (!form) return;

  var submit = document.getElementById('repoint-submit');
  var target = document.getElementById('repoint-targetUrl');
  var targetHint = document.getElementById('repoint-target-hint');
  var targetError = document.getElementById('repoint-target-error');
  var formError = document.getElementById('repoint-error');
  var loading = document.getElementById('repoint-loading');
  var warning = document.getElementById('health-warning');
  var warningCode = document.getElementById('health-warning-code');
  var warningStatus = document.getElementById('health-warning-status');
  var warningDetail = document.getElementById('health-warning-detail');
  var confirmWarning = document.getElementById('confirm-warning');
  var csrfField = form.elements._csrf;
  var csrfMeta = document.querySelector('meta[name="csrf-token"]');
  var csrfToken = csrfField ? csrfField.value : csrfMeta ? csrfMeta.getAttribute('content') : '';
  var slug = form.getAttribute('data-slug') || '';

  // The server renders the limit state with a disabled submit, so its initial
  // disabled flag is the whole signal - no second copy of the rule in JS.
  var limitReached = Boolean(submit && submit.disabled);
  var confirmationRequired = false;
  var isPending = false;

  var ERROR_COPY = {
    invalid_target: 'Target must be an http(s) URL of at most 2048 characters.',
    no_op: 'That is already the current target. Enter a different URL.',
    repoint_limit: 'The free repoint limit is reached. Upgrading is not available yet.',
    link_expired: 'This link has expired. An expiry cannot be extended from here.',
    forbidden: 'You can only repoint links you own.',
    not_found: 'This link no longer exists.',
    csrf: 'The form expired. Reload the page and try again.',
    unauthorized: 'Your session expired. Reload the page and sign in again.',
    network_error: 'Check your connection and try again.',
  };

  function syncSubmit() {
    if (!submit) return;
    submit.disabled =
      isPending || limitReached || (confirmationRequired && !(confirmWarning && confirmWarning.checked));
  }

  function clearTargetError() {
    if (!target) return;
    target.removeAttribute('aria-invalid');
    target.removeAttribute('aria-errormessage');
    if (targetError) {
      targetError.classList.add('hidden');
      targetError.textContent = '';
    }
  }

  function clearFormError() {
    if (!formError) return;
    formError.classList.add('hidden');
    formError.textContent = '';
  }

  function clearWarning() {
    confirmationRequired = false;
    if (warning) warning.classList.add('hidden');
    if (confirmWarning) confirmWarning.checked = false;
  }

  function showTargetError(code) {
    if (!target || !targetError) return;
    target.setAttribute('aria-invalid', 'true');
    target.setAttribute('aria-errormessage', targetError.id);
    targetError.classList.remove('hidden');
    targetError.textContent = '';
    var codeEl = document.createElement('span');
    codeEl.className = 'font-mono';
    codeEl.textContent = code;
    var messageEl = document.createElement('span');
    messageEl.textContent = ' ' + (ERROR_COPY[code] || 'Check this value.');
    targetError.append(codeEl, messageEl);
    target.focus();
  }

  function showFormError(code) {
    if (!formError) return;
    formError.classList.remove('hidden');
    formError.textContent = code + ' - ' + (ERROR_COPY[code] || 'Could not repoint the link. Try again.');
    formError.setAttribute('tabindex', '-1');
    formError.focus();
  }

  function showHealthWarning(health) {
    confirmationRequired = true;
    if (confirmWarning) confirmWarning.checked = false;
    if (warning) warning.classList.remove('hidden');
    if (warningCode) warningCode.textContent = 'health_warning';
    if (warningStatus) warningStatus.textContent = health.status || 'unknown';
    if (warningDetail) warningDetail.textContent = health.detail || 'The target did not respond as expected.';
    if (confirmWarning) confirmWarning.focus();
    else if (warning) warning.focus();
  }

  function setLimitState() {
    limitReached = true;
    clearWarning();
    // A 409 means the page is stale: rewrite every count and drop the
    // last-repoint banner so the summary cannot contradict the form.
    var summary = document.querySelector('[data-repoints-left]');
    var limit = summary ? summary.getAttribute('data-repoint-limit') : '';
    var label = limit ? '0 of ' + limit + ' repoints left' : 'No repoints left';
    if (summary) {
      summary.setAttribute('data-repoints-left', '0');
      summary.textContent = label;
    }
    var formCount = document.getElementById('repoint-count');
    if (formCount) formCount.textContent = label;
    var lastWarning = document.getElementById('last-repoint-warning');
    if (lastWarning) lastWarning.remove();
    if (target) target.disabled = true;
    if (targetHint) targetHint.textContent = 'The free repoint limit is reached. Upgrading is not available yet.';
    if (submit) submit.textContent = 'Upgrade to repoint more';
    syncSubmit();
  }

  function setPending(pending) {
    isPending = pending;
    if (loading) loading.classList.toggle('hidden', !pending);
    form.setAttribute('aria-busy', String(pending));
    if (submit) {
      submit.textContent = limitReached ? 'Upgrade to repoint more' : pending ? 'Repointing…' : 'Repoint target';
      if (pending) submit.setAttribute('aria-busy', 'true');
      else submit.removeAttribute('aria-busy');
    }
    syncSubmit();
  }

  if (target) {
    target.addEventListener('input', function () {
      clearTargetError();
      clearWarning();
      syncSubmit();
    });
  }
  if (confirmWarning) confirmWarning.addEventListener('change', syncSubmit);

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (!submit || isPending || limitReached) return;
    if (confirmationRequired && !(confirmWarning && confirmWarning.checked)) return;

    clearTargetError();
    clearFormError();
    setPending(true);

    try {
      var response = await fetch('/api/links/' + encodeURIComponent(slug) + '/target', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken || '' },
        body: JSON.stringify({
          targetUrl: target ? target.value.trim() : '',
          confirmWarning: Boolean(confirmWarning && confirmWarning.checked),
        }),
      });
      var result = await response.json().catch(function () {
        return {};
      });
      if (response.ok) {
        window.location.reload();
        return;
      }

      var code = result.error || 'unknown_error';
      if (code === 'health_warning') {
        showHealthWarning(result.health || {});
      } else if (code === 'repoint_limit') {
        setLimitState();
      } else if (code === 'invalid_target' || code === 'no_op') {
        showTargetError(code);
      } else {
        showFormError(code);
      }
    } catch {
      showFormError('network_error');
    } finally {
      setPending(false);
    }
  });
})();
