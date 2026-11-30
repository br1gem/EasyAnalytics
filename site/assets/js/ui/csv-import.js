import { examples } from '../app/examples.js';
import { loadExampleFile, readCsvFile } from '../app/source.js';
import { FIELDS, fileName } from '../core/data.js';
import { bounds, options } from '../core/filters.js';
import { number, period } from '../core/format.js';
import { button, el, icon, link, panel } from './dom.js';
import { help } from './learning.js';
import { recordColumns } from './records-table.js';
import { makeTable } from './table.js';

const rowPlural = new Intl.PluralRules('ru-RU');
const rowNouns = { one: 'строка', few: 'строки', many: 'строк', other: 'строк' };

const fieldDescriptions = [
  ['date', 'Дата в формате ГГГГ-ММ-ДД'],
  ['channel', 'Источник посещения, например organic'],
  ['device', 'Тип устройства, например mobile'],
  ['visits', 'Число посещений'],
  ['form_opens', 'Посещения, в которых открыли форму записи'],
  ['booking_starts', 'Посещения, в которых начали заполнение'],
  ['booking_submissions', 'Посещения, в которых отправили заявку'],
  ['confirmed_bookings', 'Посещения, в которых подтвердили запись'],
];

function step(index, title, ...body) {
  return el('li', 'import-step', el('span', 'import-step__index', String(index)),
    el('div', 'import-step__body', el('h3', '', title), ...body));
}

export function csvImport(ctx) {
  let draft;
  // A newer choice, cancellation or detached panel invalidates pending results.
  let operation = 0;
  const importStatus = el('p', 'import__status');
  importStatus.setAttribute('role', 'status');
  const importer = el('div', 'import');
  const issues = el('div', 'import__issues');
  issues.hidden = true;
  const waiting = el('p', 'muted', 'После проверки посмотрите первые строки и откройте Обзор с вашими данными.');
  const preview = el('div', 'preview');
  preview.hidden = true;

  const file = el('input', 'import__file');
  file.type = 'file';
  file.accept = '.csv,text/csv';
  file.tabIndex = -1;
  file.id = 'csv-file';
  const isCurrent = (ticket) => ticket === operation && file.isConnected;
  const fileLabel = el('label', 'sr-only', 'Файл CSV');
  fileLabel.htmlFor = file.id;
  const pick = button('Выбрать файл', 'button button--primary');
  pick.onclick = () => file.click();
  const drop = el('div', 'import__drop',
    el('span', 'import__icon', icon('upload')),
    el('div', '', el('strong', '', 'Перетащите файл сюда'), el('p', 'muted', 'Подойдёт один файл CSV')), pick, fileLabel, file);
  drop.dataset.tourTarget = 'drop';
  issues.dataset.tourTarget = 'issues';
  preview.dataset.tourTarget = 'preview';
  const template = link('Скачать шаблон CSV', 'data/template.csv', 'button import-template', false);
  template.prepend(icon('download'));
  template.dataset.tourTarget = 'template';
  template.download = 'easyanalytics-template.csv';
  const restore = button('Вернуться к демоданным', 'button button--quiet');
  const restoreStatus = el('p', 'source-summary__status muted');
  restoreStatus.setAttribute('role', 'status');
  restore.hidden = ctx.source.type === 'demo';
  restore.onclick = async () => {
    const ticket = ++operation;
    restore.disabled = true;
    preview.hidden = true;
    issues.hidden = true;
    waiting.hidden = false;
    draft = null;
    importStatus.textContent = '';
    restoreStatus.classList.remove('negative');
    restoreStatus.textContent = 'Открываем демонстрационный набор…';
    try {
      const demo = await ctx.loadDemo();
      if (!isCurrent(ticket)) return;
      ctx.setSource(demo);
      ctx.notify('Открыт демонстрационный набор.');
      document.querySelector('#import .import-template')?.focus();
    } catch {
      if (!isCurrent(ticket)) return;
      const message = 'Не удалось открыть пример. Ваши данные по-прежнему доступны.';
      if (restoreStatus.isConnected) {
        restoreStatus.classList.add('negative');
        restoreStatus.textContent = message;
      } else ctx.notify(message);
    } finally {
      restore.disabled = false;
    }
  };

  async function inspect(selected, example) {
    if (!selected) return;
    const ticket = ++operation;
    restoreStatus.textContent = '';
    draft = null;
    issues.hidden = true;
    issues.replaceChildren();
    waiting.hidden = false;
    ctx.notify('');
    preview.hidden = true;
    preview.replaceChildren();
    importStatus.textContent = 'Проверяем CSV…';
    importStatus.classList.remove('negative');
    try {
      const rows = await readCsvFile(selected);
      if (!isCurrent(ticket)) return;
      draft = { type: 'import', name: fileName(selected.name), rows };
      const apply = button('Начать анализ', 'button button--primary');
      apply.dataset.tourTarget = 'commit';
      const cancel = button('Отмена');
      const replace = button('Заменить файл', 'button button--quiet');
      replace.onclick = () => file.click();
      cancel.onclick = () => {
        operation++;
        draft = null;
        preview.hidden = true;
        preview.replaceChildren();
        waiting.hidden = false;
        importStatus.textContent = 'Загрузка отменена. Прежние данные доступны.';
        pick.focus();
      };
      function activate(currentPeriod = false) {
        if (!draft || apply.disabled) return;
        apply.disabled = true;
        try {
          ctx.setSource(draft);
          const filter = currentPeriod ? { ...ctx.filter, from: '2026-11-03', to: '2026-11-04' } : ctx.filter;
          location.assign(ctx.url('overview.html#dataset-loaded', filter));
        } catch {
          apply.disabled = false;
          importStatus.textContent = 'Браузер не сохранил CSV во вкладке. Активный набор сохранён. Освободите место или выберите меньший файл.';
          importStatus.classList.add('negative');
        }
      }
      apply.onclick = () => activate();
      const compare = example === 1 ? button('Применить 03–04.11.2026') : null;
      if (compare) compare.onclick = () => activate(true);
      const replaceNotice = example != null && ctx.source.type === 'import'
        ? el('p', 'warning', 'Начало анализа заменит активный набор в этой вкладке учебным примером.') : null;
      const name = el('strong', 'preview__name', draft.name);
      name.tabIndex = -1;
      const rowLabel = `${number(rows.length)} ${rowNouns[rowPlural.select(rows.length)]}`;
      const previewLabel = rows.length > 5 ? ' · показаны первые 5' : '';
      const channels = options(rows, 'channel').length;
      const devices = options(rows, 'device').length;
      const groupCount = (n, nouns) => `${number(n)} ${nouns[rowPlural.select(n)]}`;
      preview.replaceChildren(name,
        el('p', 'muted', `${rowLabel} · ${period(bounds(rows))}${previewLabel}`),
        el('div', 'preview__dimensions',
          el('span', '', groupCount(channels, { one: 'канал', few: 'канала', many: 'каналов' })),
          el('span', '', groupCount(devices, { one: 'устройство', few: 'устройства', many: 'устройств' }))),
        makeTable('Предварительный просмотр CSV', recordColumns((value) => value), rows.slice(0, 5)),
        ...(replaceNotice ? [replaceNotice] : []), el('div', 'import__actions', apply, compare, cancel, replace));
      waiting.hidden = true;
      preview.hidden = false;
      importStatus.textContent = 'Файл прошёл проверку. Просмотрите записи и начните анализ.';
      name.focus();
    } catch (error) {
      if (!isCurrent(ticket)) return;
      importStatus.classList.add('negative');
      importStatus.textContent = error.name === 'DataError' ? error.message : 'Не удалось прочитать файл. Выберите его ещё раз.';
      if (error.issues?.length) {
        issues.append(el('ul', 'import__errors', ...error.issues.map(({ line, field, reason }) =>
          el('li', '', `Запись ${line} · ${field} · ${reason}`))));
        if (error.count > error.issues.length) issues.append(el('p', 'muted', `Всего замечаний: ${number(error.count)}.`));
        issues.hidden = false;
        issues.tabIndex = -1;
        issues.focus();
      }
    }
  }
  file.onchange = () => {
    const selected = file.files[0];
    file.value = '';
    inspect(selected);
  };
  drop.ondragover = (event) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    drop.classList.add('import__drop--over');
  };
  drop.ondragleave = (event) => { if (!drop.contains(event.relatedTarget)) drop.classList.remove('import__drop--over'); };
  drop.ondrop = (event) => {
    event.preventDefault();
    drop.classList.remove('import__drop--over');
    if (event.dataTransfer.files.length === 1) inspect(event.dataTransfer.files[0]);
    else if (event.dataTransfer.files.length > 1) {
      operation++;
      restoreStatus.textContent = '';
      importStatus.classList.add('negative');
      draft = null;
      preview.hidden = true;
      waiting.hidden = false;
      issues.hidden = true;
      importStatus.textContent = 'Перетащите один файл CSV за раз.';
    }
  };

  const schema = makeTable('Поля CSV', [
    { label: 'Поле', rowHeader: true, render: ([key]) => el('code', '', key) },
    { label: 'Что указать', render: ([, description]) => description },
  ], fieldDescriptions);
  const details = el('details', 'format-details', el('summary', '', 'Поля и пример таблицы'), schema,
    el('pre', '', el('code', '', FIELDS.join(',') + '\n2026-11-01,organic,mobile,1000,420,210,90,45')),
    el('p', '', 'Одна строка соответствует дате, каналу и устройству. Счётчики вложены: каждая подтверждённая сессия входит во все предыдущие этапы. Указывайте целые неотрицательные числа для одной последовательной цепочки. Сочетание даты, канала и устройства должно быть уникальным. Ноль означает измеренное отсутствие событий. Если значение неизвестно, уточните его перед загрузкой.'));
  details.dataset.tourTarget = 'preparation';
  const limits = el('details', 'format-details', el('summary', '', 'Ограничения файла'),
    el('p', '', 'CSV в кодировке UTF-8, до 1 МиБ, 3 000 строк и 366 календарных дней. Разделитель: запятая или точка с запятой.'));
  const steps = el('ol', 'import-steps',
    step(1, 'Подготовьте таблицу',
      el('p', 'muted', 'Заполните шаблон. Укажите дату, канал, устройство и число посещений, дошедших до каждого этапа записи.'),
      template,
      help('Что такое CSV?', 'Это текстовый формат таблиц. Сохраните шаблон в CSV UTF-8 и проверьте первую строку заголовков.', 7),
      el('p', 'import__hint muted', 'Откройте шаблон в Excel, сохраните английские заголовки и заполните строки. Затем выберите «Сохранить как» → «CSV UTF-8». Названия каналов и устройств могут быть русскими. Пишите каждое название одинаково во всех строках и сохраняйте регистр. Конверсию посчитает сервис.'),
      details),
    step(2, 'Загрузите файл', drop, importStatus, issues,
      el('p', 'import__privacy', icon('data'), 'Файл обрабатывается в браузере. Данные доступны в этой вкладке до её закрытия, если хватает места.'),
      limits),
    step(3, 'Начните анализ', waiting, preview));
  importer.append(steps);
  const importPanel = panel('Загрузите свои данные', null, importer);
  importPanel.id = 'import';
  importPanel.tabIndex = -1;

  const library = panel('Учебные CSV', 'Скачайте пример или откройте его для проверки перед заменой набора.');
  const libraryRows = el('div', 'example-list');
  examples.forEach(([filename, title, description], index) => {
    const path = 'data/examples/' + filename;
    const download = link('Скачать CSV', path, 'button', false);
    download.download = filename;
    const open = button('Открыть пример');
    open.onclick = async () => {
      const ticket = ++operation;
      restoreStatus.textContent = '';
      draft = null;
      preview.hidden = true;
      issues.hidden = true;
      importStatus.classList.remove('negative');
      importStatus.textContent = 'Читаем учебный файл…';
      try {
        const selected = await loadExampleFile(path, filename);
        if (isCurrent(ticket)) await inspect(selected, index);
      } catch {
        if (isCurrent(ticket)) importStatus.textContent = 'Не удалось открыть учебный файл.';
      }
    };
    const row = el('article', '', el('h3', '', title), el('p', 'muted', description), el('div', 'import__actions', download, open));
    row.id = 'example-' + (index + 1);
    if (index === 0 || index === 2) row.dataset.tourTarget = index === 0 ? 'example-first' : 'example-error';
    libraryRows.append(row);
  });
  library.dataset.tourTarget = 'examples';
  library.append(libraryRows);
  return { importPanel, library, restore, restoreStatus };
}
