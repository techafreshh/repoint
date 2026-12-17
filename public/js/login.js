// Click-time feedback for the GitHub redirect: the control reports that the
// browser is leaving before GitHub answers.
(function () {
  var link = document.querySelector('[data-login-submit]');
  if (!link) return;

  link.addEventListener('click', function () {
    if (link.getAttribute('aria-busy') === 'true') return;
    link.textContent = link.getAttribute('data-loading-text') || 'Redirecting...';
    link.setAttribute('aria-busy', 'true');
  });
})();
