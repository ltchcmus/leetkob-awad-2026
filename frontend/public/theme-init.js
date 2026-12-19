/* global window, document */
(function () {
  let preference;
  try {
    preference = window.localStorage.getItem('leetkob-theme');
  } catch {
    preference = null;
  }
  const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const theme =
    preference === 'light' || preference === 'dark' ? preference : systemDark ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
})();
