import { byId } from './dom.js';
import { bindTheme } from './theme.js';

export function setupShell(notify) {
  document.documentElement.classList.add('has-js');
  bindTheme(byId('theme-toggle'), () => notify('Тема изменена. Браузер не разрешил сохранить её для других страниц.'));
  const menu = byId('menu-toggle');
  const sidebar = byId('sidebar');
  const toggle = (open) => {
    sidebar.classList.toggle('sidebar--open', open);
    menu.setAttribute('aria-expanded', String(open));
  };
  menu.hidden = false;
  menu.onclick = () => toggle(menu.getAttribute('aria-expanded') === 'false');
  sidebar.addEventListener('click', (event) => {
    if (event.target.closest('a')) toggle(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
      toggle(false);
      menu.focus();
    }
  });
}

export function showSource(ctx) {
  byId('source-name').textContent = ctx.source.type === 'import' ? ctx.source.name : 'Демонстрационный набор';
  byId('source-label').hidden = false;
  for (const anchor of document.querySelectorAll('[data-slice-link]')) {
    anchor.href = ctx.url(anchor.getAttribute('href'));
  }
}
