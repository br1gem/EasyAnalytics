import { bounds, defaultFilter, options } from '../core/filters.js';
import { period } from '../core/format.js';
import { byId } from './dom.js';

export function setupFilterForm(ctx, apply) {
  const form = byId('filter-form');
  const error = byId('filter-error');
  const from = byId('filter-from');
  const to = byId('filter-to');
  const channel = byId('filter-channel');
  const device = byId('filter-device');
  const picker = byId('date-picker');
  const presets = [...form.querySelectorAll('[data-days]')];
  const filterToggle = byId('filter-toggle');
  filterToggle.onclick = () => {
    const open = form.classList.toggle('filter__form--open');
    filterToggle.setAttribute('aria-expanded', String(open));
  };

  function showFilterError(message) {
    for (const input of [from, to]) {
      if (message) {
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', error.id);
      } else {
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
      }
    }
    error.textContent = message;
    error.hidden = !message;
  }

  function fillOptions(rows, label) {
    const range = bounds(rows);
    for (const input of [from, to]) {
      input.min = range.from;
      input.max = range.to;
    }
    for (const [select, dimension, placeholder] of [[channel, 'channel', 'Все каналы'], [device, 'device', 'Все устройства']]) {
      select.replaceChildren(new Option(placeholder, ''), ...options(rows, dimension).map((value) => new Option(label(value), value)));
    }
  }

  function update() {
    const { filter, source, result } = ctx;
    const { current, comparable } = result;
    from.value = filter.from;
    to.value = filter.to;
    channel.value = filter.channel ?? '';
    device.value = filter.device ?? '';
    showFilterError('');
    const range = period(filter);
    byId('filter-range').textContent = range;
    byId('filter-mobile-range').textContent = range;
    const scope = [filter.channel ? ctx.label(filter.channel) : 'Все каналы', filter.device ? ctx.label(filter.device) : 'Все устройства'];
    byId('slice-caption').textContent = scope.join(' · ');
    byId('coverage').textContent = !current.rows.length ? 'Нет записей по выбранным фильтрам'
      : !current.complete ? `Дни с полными данными: ${current.covered} из ${current.daily.length} полных дней`
      : comparable ? `Сравнение с периодом ${period(ctx.result.previous)}` : 'Для сравнения нужны данные за весь предыдущий период';
    let activePreset = null;
    for (const preset of presets) {
      const candidate = defaultFilter(source.rows, Number(preset.dataset.days));
      const active = activePreset === null && candidate.from === filter.from && candidate.to === filter.to;
      if (active) activePreset = preset;
      preset.setAttribute('aria-pressed', String(active));
    }
  }

  form.onsubmit = (event) => {
    event.preventDefault();
    const restoreDateFocus = picker.contains(document.activeElement);
    apply({ from: from.value, to: to.value, channel: channel.value || null, device: device.value || null });
    if (restoreDateFocus && !picker.open) picker.querySelector('summary').focus();
  };
  picker.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && picker.open) {
      picker.open = false;
      picker.querySelector('summary').focus();
    }
  });
  for (const preset of presets) preset.onclick = () => apply({
    ...defaultFilter(ctx.source.rows, Number(preset.dataset.days)), channel: ctx.filter.channel, device: ctx.filter.device,
  });
  byId('filter-reset').onclick = () => apply(defaultFilter(ctx.source.rows));

  return {
    fillOptions,
    update,
    reject() {
      picker.open = true;
      showFilterError('Укажите обе даты по порядку в пределах активного набора.');
      from.focus();
    },
    closeDates() { picker.open = false; },
    announce(filter) { byId('filter-feedback').textContent = 'Показаны данные за ' + period(filter) + '.'; },
  };
}
