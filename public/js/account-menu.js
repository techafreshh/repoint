// Disclosure behavior for the header account menu. Preline supplies the
// markup and variants; this first-party script avoids bundling its JS plugin.
(function () {
  var root = document.querySelector('[data-account-menu]');
  if (!root) return;
  var toggle = root.querySelector('[data-account-menu-toggle]');
  var panel = root.querySelector('[data-account-menu-panel]');
  if (!toggle || !panel) return;

  function setOpen(open) {
    root.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
  }

  function isOpen() {
    return root.classList.contains('open');
  }

  toggle.addEventListener('click', function () {
    setOpen(!isOpen());
  });

  document.addEventListener('click', function (event) {
    if (!root.contains(event.target)) setOpen(false);
  });

  // Tab past the last panel item (or Shift+Tab back out of the toggle) and the
  // disclosure closes: focus left it. Focus moving between the toggle and the
  // panel items stays inside root, so the menu stays open. A null
  // relatedTarget means focus went to the body or the browser chrome - also a
  // leave. Unlike Escape, this does not pull focus back to the toggle.
  root.addEventListener('focusout', function (event) {
    if (!isOpen()) return;
    if (event.relatedTarget && root.contains(event.relatedTarget)) return;
    setOpen(false);
  });

  root.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' || !isOpen()) return;
    setOpen(false);
    toggle.focus();
  });
})();
