import { COUNTS } from '../core/data.js';
import { dateShift, dayCount, previousWindow } from '../core/dates.js';

export const METRICS = {
  visits: { label: 'Посещения', formula: 'Сумма сессий посещения' },
  form_opens: { label: 'Открытия формы', formula: 'Сумма сессий с открытием формы' },
  booking_starts: { label: 'Начало заполнения', formula: 'Сумма сессий с началом заполнения' },
  booking_submissions: { label: 'Отправленные заявки', formula: 'Сумма сессий с отправкой заявки' },
  confirmed_bookings: { label: 'Подтверждения', formula: 'Сумма сессий с подтверждённой записью' },
  cr: { label: 'Общая конверсия', formula: 'Подтверждения ÷ посещения × 100%' },
  share: { label: 'Доля трафика', formula: 'Посещения сегмента ÷ посещения среза × 100%' },
};

export const percent = (numerator, denominator) => denominator > 0 ? numerator / denominator * 100 : null;

export function summarize(rows) {
  const result = Object.fromEntries(COUNTS.map((key) => [key, rows.length ? 0 : null]));
  for (const row of rows) for (const key of COUNTS) result[key] += row[key];
  result.cr = percent(result.confirmed_bookings, result.visits);
  return result;
}

export function change(current, previous, rate = false) {
  const delta = current === null || previous === null ? null : current - previous;
  return { delta, relative: rate || delta === null || previous <= 0 ? null : percent(delta, previous) };
}

export function funnel(total) {
  return COUNTS.map((key, index) => {
    const value = total[key];
    const input = index ? total[COUNTS[index - 1]] : null;
    const loss = input === null || value === null ? null : input - value;
    return { key, index, value, input, loss, share: percent(value, total.visits), rate: percent(value, input), lossRate: percent(loss, input) };
  });
}

function windowMetrics(byDate, pairCount, { from, to }) {
  const rows = [];
  const daily = [];
  let covered = 0;
  for (let i = 0; i < dayCount(from, to); i++) {
    const date = dateShift(from, i);
    const day = byDate.get(date) || [];
    rows.push(...day);
    const complete = pairCount > 0 && day.length === pairCount;
    if (complete) covered++;
    daily.push({ date, metrics: complete ? summarize(day) : null });
  }
  return { from, to, daily, rows, total: summarize(rows), covered, complete: covered === daily.length };
}

export function analyze(rows, filter) {
  const byDate = new Map();
  const pairs = new Set();
  for (const row of rows) {
    if ((filter.channel !== null && row.channel !== filter.channel) || (filter.device !== null && row.device !== filter.device)) continue;
    pairs.add(JSON.stringify([row.channel, row.device]));
    if (!byDate.has(row.date)) byDate.set(row.date, []);
    byDate.get(row.date).push(row);
  }
  const current = windowMetrics(byDate, pairs.size, filter);
  const previous = windowMetrics(byDate, pairs.size, previousWindow(filter.from, filter.to));
  return { current, previous, comparable: current.complete && previous.complete };
}

export function segments(rows, dimension, metric, direction = 'descending', names = []) {
  const groups = new Map(names.map((name) => [name, []]));
  for (const row of rows) {
    if (!groups.has(row[dimension])) groups.set(row[dimension], []);
    groups.get(row[dimension]).push(row);
  }
  const total = summarize(rows);
  const result = [...groups].map(([name, records]) => {
    const values = summarize(records);
    return { name, ...values, share: values.visits === null ? null : percent(values.visits, total.visits) };
  });
  return result.sort((a, b) => {
    if (a[metric] === null && b[metric] !== null) return 1;
    if (b[metric] === null && a[metric] !== null) return -1;
    const difference = (b[metric] - a[metric]) * (direction === 'ascending' ? -1 : 1);
    return difference || a.name.localeCompare(b.name, 'ru');
  });
}
