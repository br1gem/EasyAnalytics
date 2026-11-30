import { funnel, summarize } from '../analytics/metrics.js';
import { bar } from '../ui/bars.js';
import { button, choice, el } from '../ui/dom.js';
import { number, rate } from '../core/format.js';
import { bindTheme } from '../ui/theme.js';

bindTheme(document.getElementById('product-theme'));
const demo = document.getElementById('live-demo');
const sample = [
  { visits: 1000, form_opens: 600, booking_starts: 400, booking_submissions: 200, confirmed_bookings: 100 },
  { visits: 1200, form_opens: 690, booking_starts: 450, booking_submissions: 260, confirmed_bookings: 156 },
];
const labels = ['Посещения', 'Открытия формы', 'Начало заполнения', 'Отправленные заявки', 'Подтверждения'];
const report = el('div', 'product-demo__report');
report.setAttribute('aria-live', 'polite');
function draw(index) {
  const total = summarize([sample[index]]);
  report.replaceChildren(el('p', 'product-demo__metric', el('strong', '', rate(total.cr)), el('span', '', 'Общая конверсия')),
    ...funnel(total).map((step, i) => el('div', 'product-demo__row',
      el('div', '', el('span', '', labels[i]), el('strong', '', number(step.value))), bar(step.share, 100))));
}
demo.append(el('div', 'product-demo__head', el('h2', '', 'Путь к записи'), el('p', 'muted', 'Синтетический пример')),
  choice('Пример периода', [[0, 'Период 1'], [1, 'Период 2']], 0, draw), report);
draw(0);
