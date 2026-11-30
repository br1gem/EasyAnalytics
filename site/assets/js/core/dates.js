const DAY = 86_400_000;

export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const stamp = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === value;
}

export function dayCount(from, to) {
  return (Date.parse(to) - Date.parse(from)) / DAY + 1;
}

export function dateShift(value, days) {
  return new Date(Date.parse(value) + days * DAY).toISOString().split('T')[0];
}

export function previousWindow(from, to) {
  return { from: dateShift(from, -dayCount(from, to)), to: dateShift(from, -1) };
}
