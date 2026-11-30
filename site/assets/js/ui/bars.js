import { el, svg } from './dom.js';

export function bar(value, maximum, name = 'bar') {
  const width = value == null || !maximum ? 0 : Math.max(0, Math.min(1000, 1000 * value / maximum));
  return svg('svg', { class: 'measure-bar', viewBox: '0 0 1000 10', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    svg('rect', { width: 1000, height: 10, class: 'measure-bar__track' }),
    svg('rect', { width, height: 10, class: 'measure-bar__fill measure-bar__fill--' + name }));
}

export function barScale(labels) {
  return el('div', 'bar-scale muted', ...labels.map((label) => el('span', '', label)));
}
