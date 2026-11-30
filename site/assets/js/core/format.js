const count = new Intl.NumberFormat('ru-RU');
const ratio = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2, minimumFractionDigits: 0 });
const signed = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 2, minimumFractionDigits: 0 });
const compact = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 });
const short = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const long = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export const isRate = (key) => key === 'cr' || key === 'share';
export const number = (value) => value == null ? '—' : count.format(value);
export const rate = (value) => value == null ? '—' : ratio.format(value) + ' %';
export const moneyValue = (value) => value == null ? '—' : money.format(value);
export const delta = (value, suffix = '') => value == null ? '—' : signed.format(value).replace('-', '−') + suffix;
export const valueFor = (key, value) => isRate(key) ? rate(value) : number(value);
export const axisTick = (key, value) => isRate(key) ? rate(value) : compact.format(value);
export const shortDate = (date) => short.format(new Date(date)).replace(/\.$/, '');
export const longDate = (date) => long.format(new Date(date));
export function period({ from, to }) {
  if (from === to) return longDate(to);
  return from.slice(0, 4) === to.slice(0, 4)
    ? `${shortDate(from)} – ${shortDate(to)} ${to.slice(0, 4)}`
    : `${longDate(from)} – ${longDate(to)}`;
}
const DEMO_LABELS = new Map([
  ['organic', 'Поиск'], ['paid', 'Платный трафик'], ['direct', 'Прямые переходы'], ['social', 'Соцсети'],
  ['mobile', 'Мобильные'], ['desktop', 'Компьютеры'],
]);
export const displayLabel = (source, value) => source.type === 'demo' ? DEMO_LABELS.get(value) ?? value : value;
