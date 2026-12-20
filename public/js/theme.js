// Runs synchronously in <head> so the theme is set before first paint.
(function () {
  var stored = null;
  try {
    stored = localStorage.getItem('repoint-theme');
  } catch {}
  var dark = stored ? stored === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0A0A0A' : '#FAFAFA');
})();
