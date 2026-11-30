try {
  const theme = localStorage.getItem('easyanalytics.theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch { /* The CSS media query remains the default. */ }
