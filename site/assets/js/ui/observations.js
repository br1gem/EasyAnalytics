import { observations } from '../analytics/observations.js';
import { delta, number, period, rate } from '../core/format.js';
import { el, link } from './dom.js';

import { TRANSITIONS } from './funnel-labels.js';

function observationCopy(item, ctx) {
  if (item.id === 'cr') return {
    title: item.delta < 0 ? 'Общая конверсия снизилась' : 'Общая конверсия выросла',
    measure: delta(item.delta, ' п.п.'),
    fact: `${rate(item.past.cr)} → ${rate(item.now.cr)}. В прошлом периоде ${number(item.past.visits)} посещений, в текущем ${number(item.now.visits)}.`,
    check: 'Сопоставьте дневные значения и найдите даты, с которых началось изменение.',
    path: 'trends.html',
  };
  if (item.id === 'traffic') return {
    title: 'Трафик вырос при снижении конверсии',
    measure: delta(item.delta, ' %'),
    fact: `Посещения: ${number(item.past.visits)} → ${number(item.now.visits)}. Конверсия: ${rate(item.past.cr)} → ${rate(item.now.cr)}.`,
    check: 'Сравните долю трафика и конверсию каналов в обоих периодах.',
    path: 'segments.html',
  };
  if (item.id === 'transition') return {
    title: 'Наибольшее ухудшение · ' + TRANSITIONS[item.index],
    measure: delta(item.delta, ' п.п.'),
    fact: `${rate(item.past.rate)} → ${rate(item.rate)}. На предыдущем этапе: ${number(item.past.input)} → ${number(item.input)}.`,
    check: 'Проверьте этот переход по каналам. Сверьте даты падения с изменениями на этом этапе.',
    path: 'funnel.html',
  };
  if (item.id === 'loss-absolute') return {
    title: 'Больше всего потерь в посещениях',
    measure: number(item.loss),
    fact: `${TRANSITIONS[item.index]}. Из ${number(item.input)} к следующему этапу не перешли ${number(item.loss)} (${rate(item.lossRate)}).`,
    check: 'Посмотрите, в каких каналах сосредоточен этот объём.',
    path: 'funnel.html',
  };
  if (item.id === 'loss') return {
    title: 'Наибольшая доля потерь при входе от 100',
    measure: rate(item.lossRate),
    fact: `${TRANSITIONS[item.index]}. Потеряно ${number(item.loss)} из ${number(item.input)} на предыдущем этапе.`,
    check: 'Проверьте экран и действие, которые предшествуют следующему этапу.',
    path: 'funnel.html',
  };
  return {
    title: 'Каналы различаются по конверсии',
    measure: delta(item.best.cr - item.worst.cr, ' п.п.'),
    fact: `${ctx.label(item.best.name)}: ${rate(item.best.cr)} из ${number(item.best.visits)} посещений. ${ctx.label(item.worst.name)}: ${rate(item.worst.cr)} из ${number(item.worst.visits)} посещений.`,
    check: 'Сравните состав устройств и объём сессий внутри каждого канала.',
    path: 'segments.html',
  };
}

export function observationList(ctx) {
  const result = ctx.result;
  const items = observations(result);
  const prioritized = ['transition', 'cr', 'traffic', 'loss-absolute', 'loss', 'segments']
    .map((id) => items.find((item) => item.id === id))
    .filter(Boolean);
  const status = !result.current.complete ? 'За выбранный период есть дни с неполными данными.'
    : !result.previous.complete ? 'Для сравнения нужны данные за весь предыдущий период.' : '';
  const list = el('div', 'observations');
  if (status) list.append(el('p', 'muted', status));
  if (!prioritized.length) {
    list.append(el('p', 'empty', result.current.complete
      ? 'В этом срезе нет наблюдений по заданным порогам.'
      : 'Выберите даты, за которые есть данные по всем дням.'));
  }
  for (const item of prioritized) {
    const copy = observationCopy(item, ctx);
    const tone = item.id === 'transition' || (item.id === 'cr' && item.delta < 0) ? 'negative'
      : item.id.startsWith('loss') ? 'warning' : item.id === 'traffic' || item.id === 'segments' ? 'muted' : 'accent';
    const scope = [ctx.filter.channel && ctx.label(ctx.filter.channel), ctx.filter.device && ctx.label(ctx.filter.device)].filter(Boolean).join(' · ');
    const dates = ['cr', 'traffic', 'transition'].includes(item.id)
      ? `${period(result.current)} и ${period(result.previous)}` : period(result.current);
    const details = el('details', 'observation__details', el('summary', '', 'Данные и пояснение'),
      el('p', 'observation__period muted', [dates, scope].filter(Boolean).join(' · ')),
      el('p', '', copy.fact), el('p', 'muted', el('strong', '', 'Что проверить'), ' · ' + copy.check));
    const entry = el('article', 'observation', el('h3', '', copy.title),
      el('strong', `observation__value ${tone}`, copy.measure),
      el('div', 'observation__links', details,
        link(copy.path === 'funnel.html' ? 'Открыть воронку'
          : copy.path === 'trends.html' ? 'Посмотреть по дням' : 'Сравнить группы', ctx.url(copy.path))));
    list.append(entry);
  }
  return list;
}
