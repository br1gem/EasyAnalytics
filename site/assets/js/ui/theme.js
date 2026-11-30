export function bindTheme(control, onSaveError = () => {}) {
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => (root.dataset.theme ?? (system.matches ? 'dark' : 'light')) === 'dark';

  function sync() {
    const dark = isDark();
    control.setAttribute('aria-pressed', String(dark));
    control.title = dark ? 'Светлая тема' : 'Тёмная тема';
    control.querySelector('use').setAttribute('href', 'assets/icons/ui.svg#' + (dark ? 'sun' : 'theme'));
  }

  control.hidden = false;
  control.onclick = () => {
    const value = isDark() ? 'light' : 'dark';
    root.dataset.theme = value;
    sync();
    try { localStorage.setItem('easyanalytics.theme', value); }
    catch { onSaveError(); }
  };
  system.addEventListener('change', sync);
  window.addEventListener('pageshow', () => {
    try {
      const saved = localStorage.getItem('easyanalytics.theme');
      if (saved === 'dark' || saved === 'light') root.dataset.theme = saved;
    } catch { /* Keep the visible theme when storage fails. */ }
    sync();
  });
  sync();
}
