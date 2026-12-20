// Persisted theme toggle for the header control. The initial theme is set
// before paint by public/js/theme.js; this only flips and stores it.
(function () {
  var root = document.documentElement;
  var toggle = document.querySelector('[data-theme-toggle]');
  if (!toggle) return;

  toggle.setAttribute('aria-pressed', String(root.dataset.theme === 'dark'));
  toggle.addEventListener('click', function () {
    var next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    toggle.setAttribute('aria-pressed', String(next === 'dark'));
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'dark' ? '#0A0A0A' : '#FAFAFA');
    try {
      localStorage.setItem('repoint-theme', next);
    } catch {}
  });
})();
