import { dateShift, validDate } from './dates.js';

export function bounds(rows) {
  const dates = rows.map(({ date }) => date).sort();
  return { from: dates[0], to: dates.at(-1) };
}

export function options(rows, dimension) {
  return [...new Set(rows.map((row) => row[dimension]))].sort((a, b) => a.localeCompare(b, 'ru'));
}

export function defaultFilter(rows, days = 30) {
  const range = bounds(rows);
  const start = days ? dateShift(range.to, 1 - days) : range.from;
  return { from: validDate(start) && start > range.from ? start : range.from, to: range.to, channel: null, device: null };
}

export function validateFilter(filter, rows) {
  if (!filter || !validDate(filter.from) || !validDate(filter.to)) return false;
  const range = bounds(rows);
  if (filter.from < range.from || filter.to > range.to || filter.from > filter.to) return false;
  return ['channel', 'device'].every((dimension) => filter[dimension] === null || options(rows, dimension).includes(filter[dimension]));
}
