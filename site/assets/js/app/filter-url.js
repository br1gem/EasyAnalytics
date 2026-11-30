import { validateFilter } from '../core/filters.js';

const FILTER_KEYS = ['from', 'to', 'channel', 'device'];

export function parseFilter(search, rows) {
  if (!search) return { invalid: false, filter: null };
  const params = new URLSearchParams(search);
  const filter = Object.fromEntries(FILTER_KEYS.map((key) => [key, params.get(key)]));
  const invalid = [...params.keys()].some((key) => !FILTER_KEYS.includes(key) || params.getAll(key).length > 1)
    || !validateFilter(filter, rows);
  return { invalid, filter: invalid ? null : filter };
}

export function makeUrl(path, filter) {
  const url = new URL(path, location.href);
  url.search = new URLSearchParams(FILTER_KEYS.filter((key) => filter[key] !== null).map((key) => [key, filter[key]]));
  return url;
}
