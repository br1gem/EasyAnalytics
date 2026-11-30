import { analyze, percent, segments } from '../analytics/metrics.js';
import { scenario } from '../analytics/scenario.js';
import { worstTransition } from '../analytics/observations.js';
import { number, rate } from '../core/format.js';
import { bar } from '../ui/bars.js';
import { button, el, select } from '../ui/dom.js';
import { loadExampleRows } from '../app/source.js';
import { FIELDS, parseCsv } from '../core/data.js';
import { TRANSITIONS } from '../ui/funnel-labels.js';

export function exercise(index) {
  if (index >= 6 && index <= 8) {
    const area = el('textarea');
    area.rows = 4;
    area.value = FIELDS.join(',') + '\n2026-11-01,Поиск,Телефон,100,60,40,20,' + (index === 8 ? '30' : '10');
    const check = button('Проверить учебную таблицу');
    const feedback = el('p');
    feedback.setAttribute('role', 'status');
    check.onclick = () => {
      try { feedback.textContent = 'Корректных строк: ' + parseCsv(area.value).length; }
      catch (error) { feedback.textContent = error.issues?.map(({ line, field, reason }) => `Строка ${line}, ${field}: ${reason}`).join(' ') || error.message; }
    };
    return el('section', 'academy-exercise', el('label', 'field', 'Текст учебного CSV', area), check, feedback);
  }
  if (index === 12 || index === 13 || index === 19) {
    const isScenario = index === 19;
    const input = el('input');
    Object.assign(input, { type: 'range', min: 0, max: 100, value: isScenario ? 12 : 10 });
    const result = el('output', 'academy-exercise__result');
    result.setAttribute('aria-live', 'polite');
    const update = () => {
      const target = Number(input.value);
      if (isScenario) {
        const value = scenario({ visits: 1000, confirmed_bookings: 100 }, target);
        result.textContent = `При цели ${target}%: ${number(value.projected)} подтверждений, разница ${number(value.delta)}.`;
      } else result.textContent = `Было 20%, стало ${target}%. Разница ${target - 20} п.п., относительное изменение ${(target - 20) * 5}%.`;
    };
    input.oninput = update;
    update();
    return el('section', 'academy-exercise', el('label', 'field', isScenario ? 'Целевая конверсия' : 'Конверсия текущего периода', input), result);
  }
  if (index !== 3 && index !== 14 && index !== 15) return null;
  const labels = index === 3 ? ['Посещения', 'Подтверждения'] :
    ['Посещения', 'Открытия формы', 'Начало заполнения', 'Отправленные заявки', 'Подтверждения'];
  const initial = index === 3 ? [1000, 100] : [1000, 600, 400, 200, 100];
  const fields = labels.map((label, i) => {
    const input = el('input');
    Object.assign(input, { type: 'number', value: initial[i], min: 0, max: 1e9, step: 1, required: true });
    return { input, field: el('label', 'field', label, input) };
  });
  const result = el('div', 'academy-exercise__result');
  result.setAttribute('aria-live', 'polite');
  function update() {
    const values = fields.map(({ input }) => input.valueAsNumber);
    if (fields.some(({ input }) => !input.validity.valid) || values.some((n, i) => i > 0 && n > values[i - 1])) {
      result.textContent = 'Введите целые числа от нуля. Значение каждого этапа должно быть не больше предыдущего.';
      return;
    }
    const total = percent(values.at(-1), values[0]);
    result.replaceChildren(el('strong', '', total == null ? 'При нуле посещений конверсия не определяется.' : 'Общая конверсия: ' + rate(total)));
    if (index !== 3) values.forEach((n, i) => result.append(el('div', 'academy-funnel__stage',
      el('span', '', `${labels[i]}: ${number(n)} · от начала ${rate(percent(n, values[0]))}`),
      bar(percent(n, values[0]), 100),
      i ? el('small', 'muted', `Переход ${rate(percent(n, values[i - 1]))}. Потеря ${number(values[i - 1] - n)}.`) : null)));
  }
  fields.forEach(({ input }) => input.oninput = update);
  update();
  return el('section', 'academy-exercise', el('h3', '', 'Попробуйте изменить числа'),
    el('div', 'academy-exercise__fields', ...fields.map(({ field }) => field)), result);
}
export function caseExercise(path, complete) {
  const section = el('section', 'academy-quiz');
  const feedback = el('p', '', 'Загружаем учебный CSV…');
  feedback.setAttribute('role', 'status');
  section.append(feedback);

  async function load() {
    try {
      const rows = await loadExampleRows(path);
      const result = analyze(rows, { from: '2026-11-03', to: '2026-11-04', channel: null, device: null });
      const ranking = segments(result.current.rows, 'channel', 'cr');
      const transition = worstTransition(result);
      const fields = [
        ['Конверсия 3–4 ноября, %', result.current.total.cr],
        ['Изменение конверсии, п.п.', result.current.total.cr - result.previous.total.cr],
      ].map(([label, expected]) => {
        const input = el('input');
        Object.assign(input, { type: 'number', step: '0.01', required: true });
        return { field: el('label', 'field', label, input), matches: () => Math.abs(input.valueAsNumber - expected) < 0.005 };
      });
      for (const [label, values, expected] of [
        ['Переход с наибольшим снижением', TRANSITIONS.slice(1).map((name, i) => [String(i + 1), name]), String(transition.index)],
        ['Канал с более высокой конверсией', ranking.map(({ name }) => [name, name]).sort(), ranking[0].name],
      ]) {
        const { field, control } = select(label, [['', 'Выберите ответ'], ...values], '');
        control.required = true;
        fields.push({ field, matches: () => control.value === expected });
      }
      const submit = button('Проверить четыре ответа', 'button button--primary');
      submit.type = 'submit';
      const form = el('form', 'academy-exercise', el('div', 'academy-exercise__fields', ...fields.map(({ field }) => field)), submit, feedback);
      form.onsubmit = (event) => {
        event.preventDefault();
        const count = fields.filter(({ matches }) => matches()).length;
        feedback.textContent = count === fields.length
          ? 'Все четыре ответа верны. Сопоставьте потерю на этом переходе с разницей каналов.'
          : `Верных ответов: ${count} из ${fields.length}. Проверьте периоды и знаменатели и попробуйте ещё раз.`;
        if (count === fields.length) complete();
      };
      feedback.textContent = '';
      section.replaceChildren(el('h3', '', 'Ответы по учебному набору'), form);
    } catch {
      const retry = button('Повторить загрузку');
      retry.onclick = () => { retry.remove(); feedback.textContent = 'Загружаем учебный CSV…'; load(); };
      feedback.textContent = 'Не удалось открыть учебный CSV.';
      section.append(retry);
    }
  }

  load();
  return section;
}
