import { summarize } from '../analytics/metrics.js';
import { number, period } from '../core/format.js';
import { bounds, options } from '../core/filters.js';
import { start } from '../app/report.js';
import { csvImport } from '../ui/csv-import.js';
import { byId, el, link, panel } from '../ui/dom.js';
import { recordsTable } from '../ui/records-table.js';
import { makeTable } from '../ui/table.js';

function sourceSummary(ctx, restore, status) {
  const { source, result } = ctx;
  const all = summarize(source.rows);
  const sliced = result.current.total;
  const facts = [
    ['Строки', number(source.rows.length)],
    ['Каналы', number(options(source.rows, 'channel').length)],
    ['Устройства', number(options(source.rows, 'device').length)],
  ];
  const fullPeriod = period(bounds(source.rows));
  const stats = el('dl', 'stat-strip source-summary__stats', ...facts.map(([key, value]) =>
    el('div', 'stat-strip__item', el('dt', 'muted', key), el('dd', '', value))));
  const totals = makeTable('Итоги по источнику и срезу', [
    { label: 'Объём', rowHeader: true, render: ({ label }) => label },
    { label: 'Посещения', numeric: true, render: ({ totals }) => number(totals.visits) },
    { label: 'Подтверждения', numeric: true, render: ({ totals }) => number(totals.confirmed_bookings) },
  ], [
    { label: 'Весь набор', totals: all },
    { label: 'Выбранные фильтры', totals: sliced },
  ]);
  const area = panel('Ваши данные', fullPeriod,
    el('div', 'panel__body source-summary',
      el('strong', 'source-summary__name', source.type === 'demo' ? 'Демонстрационный набор' : source.name),
      el('p', 'muted', source.type === 'demo' ? 'Учебный пример сервиса записи.' : 'Файл открыт в этой вкладке.')),
    stats, el('p', 'source-summary__coverage muted', `В срезе: ${number(result.current.rows.length)} строк · полных дней ${result.current.covered} из ${result.current.daily.length}`), totals, el('div', 'panel__end', source.type === 'demo'
      ? link('Открыть пример', ctx.url('overview.html')) : el('div', '', restore, status)));
  area.dataset.tourTarget = 'active-data';
  area.classList.add('panel--source');
  return area;
}

function mountData(ctx, target) {
  const { importPanel, library, restore, restoreStatus } = csvImport(ctx);
  const records = recordsTable(ctx);
  const grid = el('div', 'data-grid', importPanel);
  let summary;
  byId('data-workflow').replaceChildren(grid, library);
  target.replaceChildren(records.element);

  return () => {
    const next = sourceSummary(ctx, restore, restoreStatus);
    if (summary) summary.replaceWith(next);
    else grid.append(next);
    summary = next;
    records.update();
  };
}

let mountedSource;
let refresh;
start((ctx, target) => {
  if (ctx.source !== mountedSource || !byId('csv-file')) {
    mountedSource = ctx.source;
    refresh = mountData(ctx, target);
  }
  refresh();
});
