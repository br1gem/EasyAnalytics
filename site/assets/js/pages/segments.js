import { help } from '../ui/learning.js';
import { METRICS, segments } from '../analytics/metrics.js';
import { axisTick, isRate, number, valueFor } from '../core/format.js';
import { options } from '../core/filters.js';
import { bar, barScale } from '../ui/bars.js';
import { reportDetails, button, choice, el, link, panel, select } from '../ui/dom.js';
import { start } from '../app/report.js';
import { pagedTable } from '../ui/table.js';

const keys = ['visits', 'confirmed_bookings', 'cr', 'share'];
let dimension = 'channel';
let metric = 'visits';
let direction = 'descending';

start((ctx, target) => {
  const chart = el('div', 'segment-chart');
  const summary = el('p', 'muted');
  const dimensionControl = choice('Группировка', [['channel', 'Каналы'], ['device', 'Устройства']], dimension, (value) => {
    dimension = value;
    draw();
  });
  const selectMetric = select('Показатель', keys.map((key) => [key, METRICS[key].label]), metric);
  const sort = select('Порядок', [['descending', 'По убыванию'], ['ascending', 'По возрастанию']], direction);
  const table = pagedTable('Сравнение сегментов', () => [
    { label: 'Сегмент', rowHeader: true, render: ({ name }) => ctx.label(name) },
    ...keys.map((key) => {
      const nextDirection = key === metric && direction === 'descending' ? 'ascending' : 'descending';
      const heading = button(METRICS[key].label + (metric === key ? (direction === 'descending' ? ' ↓' : ' ↑') : ''), 'table__sort');
      heading.dataset.sort = key;
      heading.onclick = () => {
        metric = key;
        direction = nextDirection;
        draw();
        target.querySelector(`[data-sort="${key}"]`)?.focus();
      };
      return { label: METRICS[key].label, heading, numeric: true, sort: metric === key ? direction : null, render: (row) => valueFor(key, row[key]) };
    }),
    { label: 'Действие', render: ({ name }) => {
      const anchor = link('Анализировать', ctx.url('funnel.html', { ...ctx.filter, [dimension]: name }));
      anchor.setAttribute('aria-label', 'Анализировать · ' + ctx.label(name));
      return anchor;
    } },
  ]);
  function draw() {
    selectMetric.control.value = metric;
    sort.control.value = direction;
    const known = options(ctx.source.rows.filter((row) => {
      const other = dimension === 'channel' ? 'device' : 'channel';
      return (!ctx.filter[other] || ctx.filter[other] === row[other]) && (!ctx.filter[dimension] || ctx.filter[dimension] === row[dimension]);
    }), dimension);
    const rows = segments(ctx.result.current.rows, dimension, metric, direction, known);
    const visible = rows.slice(0, 10);
    const volumeKey = metric === 'cr' ? 'visits' : metric;
    const max = isRate(volumeKey) ? 100 : Math.max(0, ...rows.map((row) => row[volumeKey] ?? 0));
    summary.textContent = ctx.filter[dimension] ? 'Выбрана одна группа: ' + ctx.label(ctx.filter[dimension])
      : rows.length > 10 ? `Показаны 10 из ${number(rows.length)} групп в выбранном порядке. Остальные есть в таблице.`
        : 'Общая конверсия показывает, какая доля посещений закончилась подтверждением.';
    const eligible = rows.filter((row) => row.visits >= 100);
    const volumeLeader = eligible.reduce((best, row) => !best || row.visits > best.visits ? row : best, null);
    const conversionLeader = eligible.reduce((best, row) => !best || row.cr > best.cr ? row : best, null);
    if (ctx.result.current.complete && volumeLeader !== conversionLeader &&
        volumeLeader.visits > conversionLeader.visits && conversionLeader.cr > volumeLeader.cr) {
      summary.textContent += ` Среди групп от 100 посещений: ${ctx.label(volumeLeader.name)} — ${number(volumeLeader.visits)} посещений, ${valueFor('cr', volumeLeader.cr)}; ${ctx.label(conversionLeader.name)} — ${number(conversionLeader.visits)} посещений, ${valueFor('cr', conversionLeader.cr)}.`;
    }
    const conversionMax = Math.max(5, 5 * Math.ceil(Math.max(0, ...rows.map((row) => row.cr ?? 0)) / 5));
    const labels = el('div', 'segment-compare__head',
      el('span', '', dimension === 'channel' ? 'Канал' : 'Устройство'),
      el('span', '', METRICS[volumeKey].label),
      el('span', '', 'Общая конверсия'));
    labels.children[1].dataset.tourTarget = 'group-volume';
    labels.children[2].dataset.tourTarget = 'group-rate';
    const metricCell = (key, row, limit, variant = 'bar') => el('div', 'segment-compare__metric',
      el('strong', '', valueFor(key, row[key])), bar(row[key], limit, variant));
    const list = el('ol', 'segment-list', ...visible.map((row, index) =>
      el('li', 'segment-list__row segment-compare',
        el('div', 'segment-compare__name', el('span', 'muted', String(index + 1)), el('strong', '', ctx.label(row.name))),
        metricCell(volumeKey, row, max), metricCell('cr', row, conversionMax, 'conversion'))));
    const scale = el('div', 'segment-compare__scale', el('span', ''),
      barScale(max ? [0, 1].map((part) => axisTick(volumeKey, max * part)) : ['0']),
      barScale(['0 %', axisTick('cr', conversionMax)]));
    chart.replaceChildren(...(visible.length ? [labels, list, scale] : [el('p', 'empty', 'Нет записей по выбранным фильтрам.')]));
    table.update(rows);
  }
  selectMetric.control.onchange = () => { metric = selectMetric.control.value; draw(); };
  sort.control.onchange = () => { direction = sort.control.value; draw(); };
  const filterBar = el('div', 'section-toolbar section-toolbar--segments', selectMetric.field, sort.field);
  const chartPanel = panel('Трафик и конверсия', null, el('div', 'panel__body', summary), chart);
  dimensionControl.dataset.tourTarget = 'grouping';
  sort.field.dataset.tourTarget = 'group-sort';
  chartPanel.firstElementChild.append(dimensionControl);
  chartPanel.insertBefore(filterBar, chartPanel.children[1]);
  const detailTable = reportDetails('Показатели по группам', el('p', 'table-hint muted', 'Прокрутите таблицу вправо, чтобы увидеть остальные столбцы.'), table.element);
  detailTable.dataset.tourTarget = 'group-drill';
  target.replaceChildren(chartPanel, help('Как сравнить каналы?', 'Сравните посещения и долю подтверждений отдельно. Общая конверсия канала равна подтверждениям, делённым на посещения. Затем откройте его воронку.', 16),
    detailTable);
  draw();
});
