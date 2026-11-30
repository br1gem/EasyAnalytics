import { METRICS } from '../analytics/metrics.js';
import { COUNTS } from '../core/data.js';
import { number } from '../core/format.js';
import { button, choice, el, reportDetails } from './dom.js';
import { pagedTable } from './table.js';

export function recordColumns(label, dateHeader, dateSort) {
  return [
    { label: 'Дата', heading: dateHeader, sort: dateSort, rowHeader: true, render: ({ date }) => date },
    { label: 'Канал', className: 'table__dimension', render: ({ channel }) => label(channel) },
    { label: 'Устройство', className: 'table__dimension', render: ({ device }) => label(device) },
    ...COUNTS.map((key) => ({ label: METRICS[key].label, numeric: true, render: (row) => number(row[key]) })),
  ];
}

export function recordsTable(ctx) {
  let mode = 'slice';
  let ascending = false;
  const search = el('input', 'data-search');
  search.type = 'search';
  search.name = 'record-search';
  search.autocomplete = 'off';
  search.placeholder = 'Поиск, например «мобильные»';
  const searchLabel = el('label', 'field data-search__field', el('span', '', 'Поиск по строкам'), search);
  const toggle = choice('Объём таблицы', [['slice', 'По фильтрам'], ['all', 'Весь набор']], mode, (value) => { mode = value; draw(); });
  const table = pagedTable('Записи активного набора', () => {
    const sortDate = button(ascending ? 'Дата ↑' : 'Дата ↓', 'table__sort');
    sortDate.id = 'sort-date';
    sortDate.onclick = () => { ascending = !ascending; draw(); document.getElementById('sort-date')?.focus(); };
    return recordColumns(ctx.label, sortDate, ascending ? 'ascending' : 'descending');
  });
  function draw() {
    const query = search.value.trim().toLocaleLowerCase('ru');
    const sourceRows = mode === 'all' ? ctx.source.rows : ctx.result.current.rows;
    const matches = sourceRows.filter((row) => !query || [row.date, ctx.label(row.channel), ctx.label(row.device), row.channel, row.device]
      .some((value) => value.toLocaleLowerCase('ru').includes(query)));
    matches.sort((a, b) => (ascending ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)));
    table.update(matches);
  }
  search.oninput = draw;
  const tablePanel = reportDetails('Просмотр таблицы',
    el('div', 'panel__body section-toolbar', toggle, searchLabel),
    el('p', 'table-hint muted', 'Остальные колонки доступны при прокрутке вправо.'), table.element);
  return { element: tablePanel, update: draw };
}
