import { change, funnel, segments } from './metrics.js';

export function worstTransition(result) {
  if (!result.comparable) return null;
  const current = funnel(result.current.total);
  const previous = funnel(result.previous.total);
  return current.slice(1).map((step) => ({
    ...step, past: previous[step.index], delta: step.rate - previous[step.index].rate,
  })).filter(({ input, past, delta }) => input >= 100 && past.input >= 100 && delta < 0)
    .sort((a, b) => a.delta - b.delta)[0] ?? null;
}

function conversionGapAtLeast(first, second, percentagePoints) {
  const a = BigInt(first.visits);
  const b = BigInt(second.visits);
  const difference = BigInt(first.confirmed_bookings) * b - BigInt(second.confirmed_bookings) * a;
  const absolute = difference < 0n ? -difference : difference;
  return absolute * 100n >= BigInt(percentagePoints) * a * b;
}

export function observations(result) {
  const { current, previous, comparable } = result;
  if (!current.complete || !current.rows.length) return [];
  const items = [];
  const now = current.total;
  const past = previous.total;
  if (comparable && now.visits >= 100 && past.visits >= 100 && conversionGapAtLeast(now, past, 1)) {
    items.push({ id: 'cr', now, past, delta: now.cr - past.cr });
    if (now.visits > past.visits && now.cr < past.cr) items.push({ id: 'traffic', now, past, delta: change(now.visits, past.visits).relative });
  }
  const transition = worstTransition(result);
  if (transition) items.push({ id: 'transition', ...transition });
  const losses = funnel(now).filter(({ loss }) => loss > 0);
  const absolute = losses.reduce((max, step) => !max || step.loss > max.loss ? step : max, null);
  if (absolute) items.push({ id: 'loss-absolute', ...absolute });
  const loss = losses.filter(({ input }) => input >= 100).sort((a, b) => b.lossRate - a.lossRate)[0];
  if (loss) items.push({ id: 'loss', ...loss });
  const ranked = segments(current.rows, 'channel', 'cr').filter(({ visits }) => visits >= 100);
  if (ranked.length > 1 && conversionGapAtLeast(ranked[0], ranked.at(-1), 2)) {
    items.push({ id: 'segments', best: ranked[0], worst: ranked.at(-1) });
  }
  return items;
}
