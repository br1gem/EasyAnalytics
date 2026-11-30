import { help } from '../ui/learning.js';
import { METRICS } from '../analytics/metrics.js';
import { period, valueFor } from '../core/format.js';
import { el, panel, select } from '../ui/dom.js';
import { start } from '../app/report.js';
import { timeSeries } from '../ui/timeseries.js';

const keys = Object.keys(METRICS).filter((key) => key !== 'share');
let selected = 'visits';
let chart;

start((ctx, target) => {
  const preferences = chart?.preferences();
  chart?.dispose();
  const metric = select('Метрика', keys.map((key) => [key, METRICS[key].label]), selected);
  chart = timeSeries(ctx, { metric: selected, preferences, modeSwitch: true, metricField: metric.field });
  metric.control.onchange = () => {
    selected = metric.control.value;
    chart.updateMetric(selected);
  };
  const totals = el('dl', 'stat-strip', ...keys.map((key) => el('div', 'stat-strip__item',
    el('dt', 'muted', METRICS[key].label), el('dd', '', valueFor(key, ctx.result.current.total[key])))));
  target.replaceChildren(chart.element, help('Как сравнить периоды?', 'Возьмите два окна одинаковой длины. Разность долей выражается в процентных пунктах. Проверьте даты на графике.', 12),
    panel('Итоги периода', period(ctx.filter), totals));
});
