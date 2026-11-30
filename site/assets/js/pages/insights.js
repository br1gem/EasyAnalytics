import { help } from '../ui/learning.js';
import { scenario } from '../analytics/scenario.js';
import { delta, moneyValue, number, rate } from '../core/format.js';
import { button, el, link, panel } from '../ui/dom.js';
import { observationList } from '../ui/observations.js';
import { start } from '../app/report.js';

function numericInput(label, min, max, step, placeholder = '') {
  const input = el('input');
  Object.assign(input, { type: 'number', min, max, step, placeholder, inputMode: 'decimal', autocomplete: 'off' });
  return { input, label: el('label', 'field', el('span', '', label), input) };
}

function calculator(total) {
  const shortRate = total.cr == null ? null : Number(total.cr.toFixed(4));
  const initial = shortRate == null ? '' : String(scenario(total, shortRate)?.delta === 0 ? shortRate : total.cr);
  const target = numericInput('Целевая конверсия, %', 0, 100, 'any');
  const income = numericInput('Доход за подтверждение, ₽', 0, 1_000_000, 'any', 'Необязательно');
  target.input.name = 'scenario-target';
  income.input.name = 'scenario-income';
  const slider = el('input', 'scenario__slider');
  Object.assign(slider, { type: 'range', min: 0, max: 100, step: 'any', value: initial || '0' });
  slider.setAttribute('aria-label', 'Шкала целевой конверсии');
  target.input.value = initial;
  const error = el('p', 'negative');
  error.id = 'scenario-error';
  error.setAttribute('role', 'status');
  const reset = button('Сбросить сценарий', 'button button--quiet');
  const inputs = el('div', 'scenario__inputs',
    target.label,
    el('div', 'scenario__range', slider, el('div', 'bar-scale muted', el('span', '', '0 %'), el('span', '', '100 %'))),
    income.label, error);
  const baseline = el('dl', 'scenario__baseline',
    el('div', '', el('dt', 'muted', 'Посещения'), el('dd', '', number(total.visits))),
    el('div', '', el('dt', 'muted', 'Текущая конверсия'), el('dd', '', rate(total.cr))));
  const summary = el('dl', 'scenario__result');
  inputs.dataset.tourTarget = 'scenario-rate';
  income.label.dataset.tourTarget = 'scenario-income';
  summary.dataset.tourTarget = 'scenario-result';
  summary.setAttribute('aria-live', 'polite');

  function draw() {
    const targetValue = target.input.valueAsNumber;
    const incomeValue = income.input.valueAsNumber;
    const invalidTarget = target.input.validity.badInput || (target.input.value !== '' && !target.input.validity.valid);
    const invalidIncome = income.input.validity.badInput || (income.input.value !== '' && !income.input.validity.valid);
    for (const [input, invalid] of [[target.input, invalidTarget], [income.input, invalidIncome]]) {
      if (invalid) {
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', error.id);
      } else {
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
      }
    }
    error.textContent = [
      invalidTarget ? 'Введите конверсию от 0 до 100 %.' : '',
      invalidIncome ? 'Введите доход от 0 до 1 000 000 ₽.' : '',
    ].filter(Boolean).join(' ');
    error.hidden = !error.textContent;
    const result = scenario(total, invalidTarget ? NaN : targetValue, invalidIncome ? NaN : incomeValue);
    const item = (label, value, cls = '') => el('div', '', el('dt', 'muted', label), el('dd', cls, value));
    summary.replaceChildren(
      item('Подтверждено сейчас', number(total.confirmed_bookings), 'scenario__current'),
      item('По сценарию', number(result?.projected), 'scenario__amount'),
      item('Разница', delta(result?.delta), result?.delta > 0 ? 'accent' : result?.delta < 0 ? 'negative' : ''),
      item('Условный доход', moneyValue(result?.revenue)),
      item('Изменение дохода', result?.revenueDelta > 0 ? '+' + moneyValue(result.revenueDelta) : moneyValue(result?.revenueDelta)),
    );
  }
  target.input.oninput = () => {
    if (target.input.value !== '' && target.input.validity.valid) slider.value = target.input.value;
    draw();
  };
  slider.oninput = () => {
    target.input.value = String(Math.round(slider.valueAsNumber * 10) / 10);
    slider.value = target.input.value;
    draw();
  };
  income.input.oninput = draw;
  reset.onclick = () => {
    target.input.value = initial;
    slider.value = initial || '0';
    income.input.value = '';
    draw();
  };
  const wrap = panel('Сценарный калькулятор', 'Условная модель: сколько записей подтвердится при другой конверсии и прежнем числе посещений?',
    el('div', 'scenario', baseline,
      !(total.visits > 0) ? el('p', 'empty', 'Для расчёта нужны посещения в выбранном периоде.') : null,
      summary, inputs, reset,
      el('details', 'format-details', el('summary', '', 'Допущения сценария'),
        el('p', 'muted', 'Это условная модель. Посещения и доход за запись считаются постоянными. Затраты, отмены и неполная оплата не учитываются.'))));
  wrap.classList.add('panel--scenario');
  wrap.id = 'scenario';
  wrap.tabIndex = -1;
  draw();
  return wrap;
}

function methodology() {
  const definitions = [
    ['Общая конверсия', 'Подтверждения ÷ посещения × 100%. Сначала складываем счётчики всех отобранных строк. При нулевом знаменателе показываем «—».'],
    ['Этапы и потери', 'Посещение → открытие формы → начало заполнения → отправка заявки → подтверждение. Конверсия перехода = прошедшие ÷ входящие × 100%. Потеря = входящие − прошедшие. Доля потерь = потеря ÷ входящие × 100%.'],
    ['Периоды и пропуски', 'Предыдущее окно непосредственно предшествует выбранному и имеет ту же календарную длину. Полный день содержит строки для всех известных пар канала и устройства в срезе. Явный ноль считается записью. Неполный день даёт пробел на графике.'],
    ['Изменение показателей', 'Абсолютная дельта = текущее − предыдущее. Относительная дельта разделена на предыдущее значение и умножена на 100%. Изменение конверсии выражено в процентных пунктах.'],
    ['Правила наблюдений', 'Порог изменения общей конверсии составляет 1 п.п., порог разницы сегментов составляет 2 п.п. Сравнение общей конверсии и каналов требует от 100 посещений на сторону. Абсолютная потеря учитывает все переходы, а относительная требует от 100 входящих сессий. Сравнение перехода требует такого входа в обоих периодах. Пороги эвристические. Сравнительные наблюдения требуют двух полных окон. По агрегатам нельзя установить причинную связь.'],
    ['Сценарий', 'Посещения × целевая конверсия ÷ 100 округляется до ближайшей целой записи. Разница вычисляется относительно исходного числа подтверждений. Условный доход и его изменение умножаются на введённый доход за подтверждение.'],
  ];
  const section = panel('Как считаются показатели', null, el('div', 'methodology', ...definitions.map(([title, content]) =>
    el('details', '', el('summary', '', title), el('p', 'muted', content)))));
  section.id = 'methodology';
  return section;
}

start((ctx, target) => {
  const report = panel('Что изменилось', null, observationList(ctx));
  report.dataset.tourTarget = 'findings';
  report.querySelector('.observation__details')?.setAttribute('data-tour-target', 'evidence');
  report.firstElementChild.append(link('К калькулятору', '#scenario', 'text-link mobile-jump'));
  target.replaceChildren(el('div', 'insights-grid', report, calculator(ctx.result.current.total)), help('Что означает результат сценария?', 'Посещения умножаются на целевую конверсию. Сравните результат с текущими подтверждениями и проверьте допущения.', 19), methodology());
});
