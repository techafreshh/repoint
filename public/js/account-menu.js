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

  root.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' || !isOpen()) return;
    setOpen(false);
    toggle.focus();
  });
})();
