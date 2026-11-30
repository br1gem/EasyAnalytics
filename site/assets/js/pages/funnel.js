import { help } from '../ui/learning.js';
import { funnel } from '../analytics/metrics.js';
import { worstTransition } from '../analytics/observations.js';
import { delta, number, period, rate } from '../core/format.js';
import { bar, barScale } from '../ui/bars.js';
import { reportDetails, button, el, link, panel } from '../ui/dom.js';
import { STAGES, TRANSITIONS } from '../ui/funnel-labels.js';
import { start } from '../app/report.js';
import { makeTable } from '../ui/table.js';

let selected = null;
const maxLoss = (steps, key) => steps.filter((step) => step[key] > 0).sort((a, b) => b[key] - a[key])[0];

start((ctx, target) => {
  const { current, previous, comparable } = ctx.result;
  const steps = funnel(current.total);
  const comparison = funnel(previous.total);
  const relative = maxLoss(steps, 'lossRate');
  const absolute = maxLoss(steps, 'loss');
  const worst = worstTransition(ctx.result);
  const list = el('ol', 'funnel-list');
  const detail = el('div', 'funnel-detail');
  detail.setAttribute('aria-live', 'polite');
  const controls = [];
  let chosen = selected ?? relative?.index ?? 0;

  function show(index) {
    const step = steps[index];
    const past = comparable ? comparison[index] : null;
    const conversionDelta = step.rate != null && past?.rate != null ? step.rate - past.rate : null;
    const primary = el('strong', 'funnel-detail__value', index ? rate(step.rate) : number(step.value));
    const describe = !index ? 'С этого числа начинается воронка.'
      : step.input === null ? 'Нет данных о предыдущем этапе.'
        : step.rate === null ? 'На предыдущем этапе не было посетителей.'
        : `${number(step.value)} из ${number(step.input)} перешли на этот этап.`;
    detail.replaceChildren(el('h3', '', TRANSITIONS[index]), primary, el('p', 'muted', describe),
      ...(index ? [
        el('dl', 'detail-metrics',
          el('div', '', el('dt', '', 'Не перешли'), el('dd', '', number(step.loss))),
          el('div', '', el('dt', '', 'Доля потерь'), el('dd', '', rate(step.lossRate))),
          el('div', '', el('dt', '', 'Предыдущая конверсия'), el('dd', '', rate(past?.rate))),
          el('div', '', el('dt', '', 'Изменение'), el('dd', '', delta(conversionDelta, ' п.п.')))),
        el('details', 'formula', el('summary', '', 'Как рассчитано'),
          el('p', '', 'Доля перехода = число прошедших ÷ число на предыдущем этапе. Потеря считается от того же этапа.')),
      ] : [el('p', 'formula', 'Доля этапа = сессии этапа ÷ посещения × 100%.')]));
    controls.forEach((control, i) => control.setAttribute('aria-pressed', String(i === index)));
  }

  for (const step of steps) {
    const index = step.index;
    const label = el('span', 'funnel-stage__name', el('span', 'funnel-stage__index', String(index + 1)), STAGES[index]);
    const markers = [absolute?.index === index ? 'Больше всего потерь' : '', relative?.index === index && absolute !== relative ? 'Наибольшая доля потерь' : ''].filter(Boolean);
    const control = button('', 'funnel-stage');
    control.append(el('span', 'funnel-stage__title', label, el('strong', '', number(step.value)), el('span', 'muted', rate(step.share))),
      bar(step.share, 100, 'step'),
      el('span', 'funnel-stage__meta muted', index ? `От предыдущего этапа · ${rate(step.rate)}` : 'База · все посещения',
        markers.length ? el('span', 'warning', markers.join(' · ')) : null));
    control.setAttribute('aria-controls', 'funnel-detail');
    control.onclick = () => { selected = index; chosen = index; show(index); };
    controls.push(control);
    list.append(el('li', '', control));
  }
  list.dataset.tourTarget = 'stage-list';
  controls[0].dataset.tourTarget = 'stage-counts';
  controls[1].dataset.tourTarget = 'stage-share';
  controls[4].dataset.tourTarget = 'stage-transition';
  detail.dataset.tourTarget = 'stage-detail';
  detail.id = 'funnel-detail';
  detail.tabIndex = -1;
  show(chosen);
  const main = panel('Прохождение этапов', 'Полосы показывают долю от всех посещений. Выберите этап, чтобы увидеть потери.', list, barScale(['0 %', '25 %', '50 %', '75 %', '100 %']),
    el('div', 'panel__end mobile-jump', link('К деталям перехода', '#funnel-detail')));
  if (!(current.total.visits > 0)) main.insertBefore(el('p', 'empty', current.rows.length
    ? 'За выбранный период 0 посещений. Долю можно посчитать, когда на этапе есть посетители.' : 'По выбранным фильтрам нет записей.'), list);
  const prior = worst ? el('div', 'funnel-alert', el('p', 'muted', 'Самое заметное снижение'),
    el('strong', '', TRANSITIONS[worst.index] + ' · ' + delta(worst.delta, ' п.п.')),
    el('p', 'muted', `С ${rate(worst.past.rate)} до ${rate(worst.rate)}. На предыдущем этапе было ${number(worst.past.input)}, стало ${number(worst.input)}.`))
    : el('p', 'muted funnel-alert', comparable ? 'Ухудшение по правилу 100 входящих сессий не выделено.' : 'Для сравнения нужны данные за оба периода.');
  const right = panel('Разбор перехода', period(ctx.filter), detail, prior, el('div', 'panel__end', link('Открыть выводы', ctx.url('insights.html'))));
  right.classList.add('panel--transition');
  const transitions = makeTable('Переходы воронки', [
    { label: 'Переход', rowHeader: true, render: ({ index }) => TRANSITIONS[index] },
    { label: 'Входящие', numeric: true, render: ({ input }) => number(input) },
    { label: 'Прошли', numeric: true, render: ({ value }) => number(value) },
    { label: 'Конверсия', numeric: true, render: (step) => rate(step.rate) },
    { label: 'Потеря', numeric: true, render: ({ loss }) => number(loss) },
    { label: 'Доля потерь', numeric: true, render: ({ lossRate }) => rate(lossRate) },
  ], steps.slice(1));
  target.replaceChildren(el('div', 'funnel-grid', main, right), help('Как читать потери?', 'Вычтите число на следующем этапе из числа на предыдущем. Чтобы узнать долю потерь, разделите разность на предыдущий этап. Проверьте, где потери выше.', 14),
    reportDetails('Таблица переходов', transitions,
      el('div', 'panel__end', link('Методика расчётов', ctx.url('insights.html#methodology')))));
});
