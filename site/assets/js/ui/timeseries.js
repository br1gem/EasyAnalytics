import { METRICS } from '../analytics/metrics.js';
import { axisTick, isRate, longDate, period, shortDate, valueFor } from '../core/format.js';
import { button, choice, el, panel, svg } from './dom.js';
import { pagedTable } from './table.js';

import { chartCeiling, connectedRuns } from './chart-scale.js';

export function timeSeries(ctx, { metric = 'visits', modeSwitch = false, preferences, metricField } = {}) {
  let mode = preferences?.mode ?? 'line';
  let wantsComparison = preferences?.wantsComparison ?? true;
  let comparison = wantsComparison && ctx.result.comparable;
  let currentIndex = null;
  let pinned = false;
  let chartWidth = 0;
  let geometry;
  let cursor;
  const { current, previous } = ctx.result;
  const title = el('span', '', METRICS[metric].label);
  const chart = panel(title, period(current));
  chart.classList.add('panel--chart');
  const header = chart.firstElementChild;
  const unit = el('p', 'chart__unit muted');
  const comparisonButton = button('Предыдущий период', 'chart__legend');
  const comparisonKey = el('span', 'chart__key chart__key--past');
  const comparisonLabel = el('span');
  comparisonButton.replaceChildren(comparisonKey, comparisonLabel);
  const currentKey = el('span', 'chart__legend', el('span', 'chart__key'), 'Текущий период');
  const legends = el('div', 'chart__legends', currentKey, comparisonButton);
  const appearance = modeSwitch ? choice('Вид графика', [['line', 'Линия'], ['bar', 'Столбцы']], mode, (next) => {
    mode = next;
    draw();
  }) : null;
  if (appearance) appearance.dataset.tourTarget = 'chart-mode';
  if (metricField) metricField.dataset.tourTarget = 'metric';
  comparisonButton.dataset.tourTarget = 'comparison';
  chart.dataset.tourTarget = modeSwitch ? 'practice' : 'chart';
  if (appearance || metricField) header.append(el('div', 'chart__head-actions', metricField, appearance));
  const viewport = el('div', 'chart__viewport');
  viewport.tabIndex = 0;
  viewport.setAttribute('role', 'group');
  viewport.setAttribute('aria-describedby', 'chart-help');
  const tip = el('div', 'chart__tip');
  tip.hidden = true;
  tip.setAttribute('role', 'status');
  const canvas = el('div', 'chart__canvas');
  const empty = el('p', 'chart__empty', 'По этим фильтрам нет значений по дням.');
  const idle = el('p', 'chart__idle muted', 'Выберите день на графике, чтобы увидеть точные значения.');
  const readout = el('div', 'chart__readout', idle, tip);
  viewport.append(canvas, empty, readout);
  const tableToggle = el('summary', '', 'Показать значения');
  const disclosure = el('details', 'chart__table', tableToggle);
  disclosure.dataset.tourTarget = 'values';
  const table = pagedTable('Дневные значения', () => [
    { label: 'Дата', rowHeader: true, render: ({ day }) => longDate(day.date) },
    { label: METRICS[metric].label, numeric: true, render: ({ day }) => valueFor(metric, day.metrics?.[metric]) },
    ...(comparison ? [
      { label: 'Предыдущая дата', render: ({ prev }) => longDate(prev.date) },
      { label: 'Предыдущий период', numeric: true, render: ({ prev }) => valueFor(metric, prev.metrics?.[metric]) },
    ] : []),
  ]);
  const formula = el('p', 'chart__formula muted');
  disclosure.append(formula, table.element);
  const hint = el('p', 'sr-only', 'Стрелки влево и вправо выбирают день. Home и End переходят к краям. Enter закрепляет дату, Escape снимает закрепление.');
  hint.id = 'chart-help';
  const head = el('div', 'chart__head', header, el('div', 'chart__toolbar', unit, legends));
  chart.append(
    head, viewport, hint, disclosure,
  );

  function updateLegend() {
    comparisonKey.hidden = !comparison;
    comparisonLabel.textContent = comparison ? 'Предыдущий период'
      : ctx.result.comparable ? 'Включить сравнение' : 'Сравнение недоступно';
    comparisonButton.setAttribute('aria-pressed', String(comparison));
    comparisonButton.setAttribute('aria-label', 'Сравнение с предыдущим периодом');
  }

  function updateTable() {
    table.update(current.daily.map((day, index) => ({ day, prev: previous.daily[index] })));
  }

  function draw() {
    if (!chartWidth) return;
    const values = current.daily.map((day) => day.metrics?.[metric]);
    const pastValues = comparison ? previous.daily.map((day) => day.metrics?.[metric]) : [];
    const all = [...values, ...pastValues].filter((value) => value != null);
    empty.hidden = all.length > 0;
    viewport.setAttribute('aria-label', `Дневной график · ${METRICS[metric].label}`);
    const width = chartWidth;
    const height = width < 440 ? 221 : modeSwitch ? 362 : 248;
    const max = chartCeiling(metric, Math.max(0, ...all));
    const tickLabels = Array.from({ length: 5 }, (_, i) => axisTick(metric, max * i / 4));
    const left = Math.max(52, 12 + Math.max(...tickLabels.map((label) => label.length)) * 7);
    const right = width < 440 ? 15 : 21;
    const top = 23;
    const base = height - 29;
    const plotWidth = width - left - right;
    const band = plotWidth / values.length;
    const padding = mode === 'bar' ? band / 2 : 0;
    const x = (index) => left + (values.length === 1 ? plotWidth / 2 : padding + index * (plotWidth - 2 * padding) / (values.length - 1));
    const y = (value) => base - (base - top) * value / max;
    geometry = { x, y, top, base, band, count: values.length };
    const plot = svg('svg', { viewBox: `0 0 ${width} ${height}`, width, height, class: 'chart__svg', 'aria-hidden': 'true' });
    const pattern = svg('pattern', { id: 'past-hatch', width: 5, height: 5, patternUnits: 'userSpaceOnUse' },
      svg('path', { d: 'M-1 1L1 -1M0 5L5 0M4 6L6 4', class: 'chart__hatch' }));
    plot.append(svg('defs', {}, pattern));
    for (let i = 0; i <= 4; i++) {
      const value = max * i / 4;
      const py = y(value);
      plot.append(svg('line', { x1: left, x2: width - right, y1: py, y2: py, class: i ? 'chart__grid' : 'chart__base' }),
        svg('text', { x: left - 8, y: py + 4, 'text-anchor': 'end', class: 'chart__tick' }, tickLabels[i]));
    }
    const count = Math.min(values.length, Math.max(2, Math.floor(plotWidth / (width < 440 ? 100 : 115)) + 1));
    for (let i = 0; i < count; i++) {
      const index = count === 1 ? 0 : Math.round(i * (values.length - 1) / (count - 1));
      plot.append(svg('text', { x: x(index), y: height - 7, class: 'chart__tick',
        'text-anchor': count === 1 || padding >= 30 ? 'middle' : i === 0 ? 'start' : i === count - 1 ? 'end' : 'middle' }, shortDate(current.daily[index].date)));
    }
    const series = comparison ? [[pastValues, 'past'], [values, 'now']] : [[values, 'now']];
    for (const [data, name] of series) {
      if (mode === 'line') {
        for (const run of connectedRuns(data)) {
          if (run.length === 1) {
            const [[index, value]] = run;
            plot.append(svg('circle', { cx: x(index), cy: y(value), r: 3, class: 'chart__point chart__point--' + name }));
          } else {
            const points = run.map(([index, value]) => `${x(index)},${y(value)}`).join(' ');
            if (name === 'now') {
              plot.insertBefore(svg('polygon', { class: 'chart__area',
                points: `${x(run[0][0])},${base} ${points} ${x(run.at(-1)[0])},${base}` }), plot.children[1]);
            }
            plot.append(svg('polyline', { points, class: 'chart__line chart__line--' + name }));
          }
        }
      } else {
        const barWidth = Math.min(34, band * (comparison ? .34 : .67));
        for (const [index, value] of data.entries()) {
          if (value == null) continue;
          const offset = comparison ? (name === 'now' ? .58 : -.58) * barWidth : 0;
          const barX = x(index) + offset - barWidth / 2;
          if (value === 0) {
            plot.append(svg('line', { x1: barX, x2: barX + barWidth, y1: base, y2: base, class: 'chart__line chart__line--' + name }));
          } else {
            plot.append(svg('rect', { x: barX, y: y(value), width: barWidth, height: base - y(value),
              rx: Math.min(2, barWidth / 4), class: 'chart__bar chart__bar--' + name }));
          }
        }
      }
    }
    cursor = svg('g', { class: 'chart__cursor', hidden: '' });
    plot.append(cursor);
    canvas.replaceChildren(plot);
    paintCursor();
  }

  function paintCursor() {
    if (!cursor) return;
    const index = currentIndex;
    tip.hidden = index === null;
    idle.hidden = index !== null;
    cursor.toggleAttribute('hidden', index === null);
    if (index === null) return;
    const day = current.daily[index];
    const previousDay = comparison ? previous.daily[index] : null;
    const { x, y, top, base, band } = geometry;
    cursor.replaceChildren(svg('line', { x1: x(index), x2: x(index), y1: top, y2: base, class: 'chart__crosshair' }));
    const currentValue = day.metrics?.[metric];
    if (currentValue != null && geometry.count > 1) cursor.append(svg('line', {
      x1: geometry.x(0), x2: geometry.x(geometry.count - 1), y1: y(currentValue), y2: y(currentValue),
      class: 'chart__crosshair chart__crosshair--horizontal',
    }));
    for (const [entry, name] of [[day, 'now'], [previousDay, 'past']]) {
      const value = entry?.metrics?.[metric];
      const offset = mode === 'bar' && comparison ? (name === 'now' ? .58 : -.58) * Math.min(34, band * .34) : 0;
      if (value != null) cursor.append(svg('circle', { cx: x(index) + offset, cy: y(value), r: 4.5, class: 'chart__point chart__point--' + name }));
    }
    const row = (entry, past = false) => el('div', 'chart__tip-row',
      el('span', 'chart__key' + (past ? ' chart__key--past' : '')),
      el('span', '', longDate(entry.date)),
      el('strong', '', entry.metrics?.[metric] == null ? 'Нет значения' : valueFor(metric, entry.metrics[metric])));
    tip.replaceChildren(...[row(day), previousDay ? row(previousDay, true) : null, pinned ? el('small', 'muted', 'Дата закреплена · Esc') : null].filter(Boolean));
  }

  function move(index) {
    const next = Math.max(0, Math.min(current.daily.length - 1, index));
    if (next !== currentIndex) {
      currentIndex = next;
      paintCursor();
    }
  }
  function pointerIndex(event) {
    const local = event.clientX - canvas.getBoundingClientRect().left;
    const start = geometry.x(0);
    const end = geometry.x(geometry.count - 1);
    return end === start ? 0 : Math.round((local - start) / (end - start) * (geometry.count - 1));
  }
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse' && !pinned && geometry) move(pointerIndex(event));
  });
  canvas.addEventListener('pointerleave', () => {
    if (!pinned && document.activeElement !== viewport) { currentIndex = null; paintCursor(); }
  });
  canvas.addEventListener('click', (event) => {
    if (!geometry) return;
    const index = Math.max(0, Math.min(geometry.count - 1, pointerIndex(event)));
    if (pinned && currentIndex === index) { pinned = false; currentIndex = null; }
    else { currentIndex = index; pinned = true; }
    paintCursor();
  });
  viewport.addEventListener('focus', () => { if (currentIndex === null) move(0); });
  viewport.addEventListener('blur', () => {
    if (!pinned) { currentIndex = null; paintCursor(); }
  });
  viewport.addEventListener('keydown', (event) => {
    const next = { ArrowLeft: (currentIndex ?? 0) - 1, ArrowRight: (currentIndex ?? -1) + 1, Home: 0, End: current.daily.length - 1 };
    if (Object.hasOwn(next, event.key)) move(next[event.key]);
    else if (event.key === 'Escape') { pinned = false; currentIndex = null; paintCursor(); }
    else if (event.key === 'Enter' || event.key === ' ') {
      if (pinned) { pinned = false; currentIndex = null; }
      else { pinned = true; currentIndex ??= 0; }
      paintCursor();
    } else return;
    event.preventDefault();
  });

  function updateMetric(next) {
    metric = next;
    title.textContent = METRICS[metric].label + ' по дням';
    unit.textContent = isRate(metric) ? 'Конверсия, %' : 'Сессии';
    formula.textContent = METRICS[metric].formula;
    updateTable();
    draw();
  }
  comparisonButton.disabled = !ctx.result.comparable;
  updateLegend();
  if (!ctx.result.comparable) comparisonButton.title = 'Для сравнения нужны данные за все дни обоих периодов';
  comparisonButton.onclick = () => {
    wantsComparison = !comparison;
    comparison = wantsComparison;
    updateLegend();
    updateTable();
    draw();
  };
  const observer = new ResizeObserver(([entry]) => {
    if (!viewport.isConnected) { observer.disconnect(); return; }
    const newWidth = Math.round(entry.contentRect.width);
    if (newWidth && newWidth !== chartWidth) { chartWidth = newWidth; draw(); }
  });
  observer.observe(viewport);
  updateMetric(metric);
  return { element: chart, updateMetric, preferences: () => ({ mode, wantsComparison }), dispose: () => observer.disconnect() };
}
