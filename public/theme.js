(function () {
  var key = 'stellog.theme';

  function current() {
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  function apply(theme, persist) {
    document.documentElement.setAttribute('data-theme', theme);
    if (persist) {
      try {
        localStorage.setItem(key, theme);
        localStorage.setItem(key + '-set', '1');
      } catch (e) {}
    }
    document.querySelectorAll('[data-theme-value]').forEach(function (button) {
      button.setAttribute('aria-pressed', button.getAttribute('data-theme-value') === theme ? 'true' : 'false');
    });
    var next = theme === 'light' ? 'dark' : 'light';
    document.querySelectorAll('[data-theme-toggle]').forEach(function (button) {
      button.setAttribute('aria-label', next === 'light' ? 'Switch to light theme' : 'Switch to dark theme');
    });
  }

  document.querySelectorAll('[data-theme-value]').forEach(function (button) {
    button.addEventListener('click', function () {
      apply(button.getAttribute('data-theme-value'), true);
    });
  });

  document.querySelectorAll('[data-theme-toggle]').forEach(function (button) {
    button.addEventListener('click', function () {
      apply(current() === 'light' ? 'dark' : 'light', true);
    });
  });

  apply(current(), false);

  var bar = document.querySelector('header');
  if (bar) {
    var paintBar = function () {
      bar.classList.toggle('scrolled', window.scrollY > 0);
    };
    paintBar();
    window.addEventListener('scroll', paintBar, { passive: true });
  }
})();
