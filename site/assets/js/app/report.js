import { analyze } from '../analytics/metrics.js';
import { displayLabel } from '../core/format.js';
import { defaultFilter, validateFilter } from '../core/filters.js';
import { byId, button, el } from '../ui/dom.js';
import { setupFilterForm } from '../ui/filter-form.js';
import { setupShell, showSource } from '../ui/shell.js';
import { makeUrl, parseFilter } from './filter-url.js';
import { STORAGE, persist, readSession } from './session.js';
import { loadDemo } from './source.js';

export async function start(render) {
  const app = byId('app');
  const loading = byId('loading');
  const notice = byId('app-notice');
  const warnings = new Map();
  const ctx = {
    url(path, filter = ctx.filter) { return makeUrl(path, filter).href; },
    label(value) { return displayLabel(ctx.source, value); },
    notify(message, key = 'action') {
      if (message) warnings.set(key, message);
      else warnings.delete(key);
      notice.textContent = [...warnings.values()].join(' ');
      notice.hidden = !warnings.size;
    },
    setSource(source) {
      const filter = defaultFilter(source.rows);
      persist(source, filter);
      ctx.source = source;
      ctx.filter = filter;
      sessionFilter = filter;
      history.replaceState(null, '', makeUrl(location.href, filter));
      ctx.notify('', 'query');
      filterForm.fillOptions(ctx.source.rows, ctx.label);
      draw();
    },
    loadDemo,
  };
  let sessionFilter;

  setupShell(ctx.notify);
  const filterForm = setupFilterForm(ctx, apply);

  function draw() {
    ctx.result = analyze(ctx.source.rows, ctx.filter);
    filterForm.update();
    showSource(ctx);
    app.hidden = false;
    render(ctx, byId('page-content'));
  }

  function resolveUrl() {
    const { invalid, filter } = parseFilter(location.search, ctx.source.rows);
    const stored = validateFilter(sessionFilter, ctx.source.rows) ? sessionFilter : null;
    ctx.notify(sessionFilter && !stored ? 'Сохранённые фильтры не подходят к этому набору.' : '', 'saved-filter');
    ctx.notify(invalid ? 'Параметры ссылки не подходят к текущему набору. Выбран доступный период.' : '', 'query');
    ctx.filter = filter ?? stored ?? defaultFilter(ctx.source.rows);
    history.replaceState(null, '', makeUrl(location.href, ctx.filter));
  }

  function saveFilter() {
    sessionFilter = ctx.filter;
    try { persist(ctx.source, ctx.filter); }
    catch { ctx.notify('Браузер ограничил хранилище вкладки. Фильтры доступны по адресу страницы.', 'storage'); }
  }

  function apply(filter) {
    if (!validateFilter(filter, ctx.source.rows)) {
      filterForm.reject();
      return;
    }
    const next = makeUrl(location.href, filter);
    if (next.href !== location.href) history.pushState(null, '', next);
    ctx.filter = filter;
    ctx.notify('', 'query');
    filterForm.closeDates();
    saveFilter();
    draw();
    filterForm.announce(filter);
  }

  async function init(reload = false) {
    loading.hidden = false;
    app.hidden = true;
    let saved;
    try {
      saved = readSession(sessionStorage.getItem(STORAGE));
      if (saved.damaged) {
        ctx.notify('Сохранённые данные повреждены. Открываем демоданные.', 'storage');
        sessionStorage.removeItem(STORAGE);
      }
    } catch { ctx.notify('Браузер ограничил хранилище вкладки. Импорт может быть недоступен.', 'storage'); }
    sessionFilter = saved?.filter;
    try {
      ctx.source = saved?.source ?? await loadDemo({ reload });
    } catch {
      const retry = button('Повторить загрузку', 'button');
      retry.onclick = async () => {
        retry.disabled = true;
        await init(true);
      };
      loading.replaceChildren(el('p', '', 'Не удалось загрузить демоданные. Проверьте локальный сервер и повторите.'), retry);
      return;
    }
    loading.hidden = true;
    resolveUrl();
    filterForm.fillOptions(ctx.source.rows, ctx.label);
    saveFilter();
    draw();
    if (['#import', '#methodology', '#scenario', '#example-1', '#example-2', '#example-3'].includes(location.hash)) byId(location.hash.slice(1))?.scrollIntoView();
  }

  window.addEventListener('popstate', () => {
    if (!ctx.source) return;
    const previous = ctx.filter;
    resolveUrl();
    if (Object.keys(previous).every((key) => previous[key] === ctx.filter[key])) return;
    saveFilter();
    draw();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) init();
  });
  await init();
}
