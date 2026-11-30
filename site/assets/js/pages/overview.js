import { help } from '../ui/learning.js';
import { change, funnel, METRICS, segments } from '../analytics/metrics.js';
import { observations } from '../analytics/observations.js';
import { delta, isRate, number, period, rate, valueFor } from '../core/format.js';
import { button, byId, el, icon, link, panel } from '../ui/dom.js';
import { start } from '../app/report.js';
import { STAGES, TRANSITIONS } from '../ui/funnel-labels.js';
import { timeSeries } from '../ui/timeseries.js';

import { bar } from '../ui/bars.js';

const KEYS = ['visits', 'confirmed_bookings', 'cr', 'booking_submissions'];
let selected = 'visits';
let chart;
const welcomePreference = 'easyanalytics.welcome.dismissed';
let welcomeDismissed = false;
let confirmationSource;
try { welcomeDismissed = localStorage.getItem(welcomePreference) === '1'; } catch { /* Keep the preference in this page. */ }

function firstVisit(ctx) {
  const welcome = byId('welcome');
  welcome.hidden = welcomeDismissed || ctx.source.type === 'import';
  const markSeen = () => {
    welcomeDismissed = true;
    try { localStorage.setItem(welcomePreference, '1'); } catch { /* The current page retains the preference. */ }
  };
  const dismiss = () => {
    markSeen();
    welcome.hidden = true;
    document.querySelector('.kpi[aria-pressed="true"]')?.focus({ preventScroll: true });
  };
  byId('welcome-example').onclick = dismiss;
  byId('welcome-close').onclick = dismiss;
  welcome.querySelector('a').onclick = markSeen;

  const status = byId('import-confirmation');
  if (confirmationSource !== ctx.source) {
    status.hidden = true;
    status.replaceChildren();
  }
  if (location.hash === '#dataset-loaded') {
    if (ctx.source.type === 'import') {
      confirmationSource = ctx.source;
      status.replaceChildren(icon('check'), el('span', '', 'Данные загружены. Открыт отчёт по файлу ', el('strong', '', ctx.source.name), '.'));
      status.hidden = false;
    }
    history.replaceState(history.state, '', ctx.url('overview.html'));
  }
}

function highlights(ctx) {
  const items = observations(ctx.result);
  const traffic = items.find(({ id }) => id === 'traffic');
  const overall = items.find(({ id }) => id === 'cr');
  const transition = items.find(({ id }) => id === 'transition');
  const relativeLoss = items.find(({ id }) => id === 'loss');
  const absoluteLoss = items.find(({ id }) => id === 'loss-absolute');
  const notable = traffic ?? overall;
  const title = traffic ? 'Трафик вырос, конверсия снизилась'
    : overall ? (overall.delta < 0 ? 'Конверсия снизилась' : 'Конверсия выросла')
      : transition ? 'Изменилось прохождение воронки'
        : relativeLoss ? 'Самая высокая доля потерь при входе от 100'
          : absoluteLoss ? 'Наибольшая потеря по объёму'
          : ctx.result.comparable ? 'Нет заметных изменений' : 'Сравнение пока недоступно';
  const text = notable
    ? (traffic ? `Посещений стало на ${rate(traffic.delta)} больше. ` : '') +
      `Доля посещений с подтверждённой записью изменилась с ${rate(notable.past.cr)} до ${rate(notable.now.cr)}.`
    : transition ? `${TRANSITIONS[transition.index]}. Конверсия снизилась с ${rate(transition.past.rate)} до ${rate(transition.rate)}.`
      : relativeLoss ? `${TRANSITIONS[relativeLoss.index]}. Доля потерь ${rate(relativeLoss.lossRate)} от предыдущего этапа.`
        : absoluteLoss ? `${TRANSITIONS[absoluteLoss.index]}. Не перешли ${number(absoluteLoss.loss)} из ${number(absoluteLoss.input)} посещений с предыдущего этапа.`
        : ctx.result.comparable ? 'Изменения не достигли порогов для наблюдений.'
          : 'Для сравнения нужны данные за выбранный и предыдущий периоды.';
  const insight = el('section', 'report-insight', el('h2', '', notable || transition ? 'Что изменилось?' : 'Что видно в срезе?'),
    el('div', '', el('h3', '', title), el('p', 'muted', text)),
    el('div', 'report-insight__actions', link('Посмотреть потери в воронке', ctx.url('funnel.html'), 'button'),
      link('Все выводы', ctx.url('insights.html'))));
  insight.dataset.tourTarget = 'insight';
  return insight;
}

function overview(ctx, target) {
  const preferences = chart?.preferences();
  chart?.dispose();
  chart = timeSeries(ctx, { metric: selected, preferences });
  const { current, previous, comparable } = ctx.result;
  const controls = [];
  const metrics = el('section', 'kpis');
  metrics.dataset.tourTarget = 'kpis';
  metrics.setAttribute('aria-label', 'Показатель на графике');
  for (const key of KEYS) {
    const label = key === 'booking_submissions' ? 'Отправки заявок' : METRICS[key].label;
    const changeValue = comparable ? change(current.total[key], previous.total[key], isRate(key)) : null;
    const changeNumber = isRate(key) ? changeValue?.delta : changeValue?.relative;
    const tone = key === 'visits' || key === 'booking_submissions' || changeNumber == null || changeNumber === 0 ? 'muted' : changeNumber < 0 ? 'negative' : 'accent';
    const metricButton = button('', key === 'cr' ? 'kpi kpi--conversion' : 'kpi');
    metricButton.dataset.metric = key;
    metricButton.setAttribute('aria-pressed', String(key === selected));
    const labelId = `metric-${key}`;
    const labelNode = el('span', 'kpi__label', label);
    labelNode.id = labelId;
    metricButton.setAttribute('aria-labelledby', labelId);
    const amount = el('span', 'kpi__value', valueFor(key, current.total[key]));
    amount.id = `${labelId}-value`;
    const difference = el('span', 'kpi__delta ' + tone,
      changeNumber == null ? (changeValue?.delta == null ? 'Нет сравнения' : delta(changeValue.delta) + ' сессий')
        : delta(changeNumber, isRate(key) ? ' п.п.' : ' %'));
    difference.id = `${labelId}-delta`;
    difference.title = comparable ? `Предыдущий период · ${period(previous)}` : 'Сравнение недоступно';
    const formula = el('span', 'sr-only', METRICS[key].formula);
    formula.id = `${labelId}-formula`;
    metricButton.setAttribute('aria-describedby', `${amount.id} ${difference.id} ${formula.id}`);
    metricButton.append(el('span', 'kpi__top', labelNode, icon('trends')), amount, difference);
    metricButton.onclick = () => {
      selected = key;
      for (const control of controls) control.setAttribute('aria-pressed', String(control === metricButton));
      chart.updateMetric(key);
    };
    controls.push(metricButton);
    metrics.append(metricButton);
  }
  const steps = funnel(current.total).map((step) =>
    el('li', 'summary-list__row', el('span', '', STAGES[step.index]), el('strong', '', number(step.value)),
      el('span', 'muted', rate(step.share)), bar(step.share, 100)));
  const funnelPanel = panel('Путь к записи', 'Доля от всех посещений', el('ol', 'summary-list summary-list--bars', ...steps),
    el('div', 'panel__end', link('Открыть воронку', ctx.url('funnel.html'))));

  const rows = segments(current.rows, 'channel', 'visits');
  const distribution = el('ul', 'summary-list summary-list--bars', ...rows.slice(0, 4).map((row) =>
    el('li', 'summary-list__row', el('span', '', ctx.label(row.name)), el('strong', '', number(row.visits)),
      el('span', 'muted', rate(row.share)), bar(row.share, 100))));
  const segmentPanel = panel('Источники трафика', 'Доля посещений по каналу',
    rows.length ? distribution : el('p', 'empty', 'За выбранный период записей нет.'),
    el('div', 'panel__end', link('Сравнить каналы', ctx.url('segments.html'))));
  const report = el('div', 'report', metrics, highlights(ctx), chart.element, help('Что означает общая конверсия?', 'Подтверждения разделите на посещения и умножьте на 100%. Сравните долю между периодами, чтобы понять, меняется ли результат при том же объёме трафика.', 3));
  target.replaceChildren(report, el('div', 'split-grid overview-detail', funnelPanel, segmentPanel));
  firstVisit(ctx);
}
start(overview);
