import { el, button } from './dom.js';
import { number } from '../core/format.js';

export function makeTable(caption, columns, rows) {
  const table = el('table', 'table', el('caption', 'sr-only', caption));
  const head = el('tr');
  for (const column of columns) {
    const cell = el('th', column.numeric ? 'table__number' : column.className || '', column.heading || column.label);
    cell.scope = 'col';
    if (column.sort) cell.setAttribute('aria-sort', column.sort);
    head.append(cell);
  }
  const body = el('tbody');
  for (const row of rows) {
    const line = el('tr');
    for (const column of columns) {
      const cell = el(column.rowHeader ? 'th' : 'td', column.numeric ? 'table__number' : column.className || '', column.render(row));
      if (column.rowHeader) cell.scope = 'row';
      line.append(cell);
    }
    body.append(line);
  }
  table.append(el('thead', '', head), body);
  const scroll = el('div', 'table-scroll', table);
  scroll.tabIndex = 0;
  scroll.setAttribute('role', 'region');
  scroll.setAttribute('aria-label', caption);
  return scroll;
}

export function pagedTable(caption, getColumns, size = 25) {
  const items = el('div');
  const count = el('p', 'muted', '');
  count.setAttribute('role', 'status');
  const prev = button('Назад');
  const next = button('Далее');
  const paging = el('div', 'pagination', count, el('div', 'pagination__buttons', prev, next));
  let data = [];
  let page = 0;

  function draw() {
    const start = page * size;
    const shown = data.slice(start, start + size);
    items.replaceChildren(shown.length
      ? makeTable(caption, getColumns(), shown)
      : el('p', 'empty', 'Записей нет. Проверьте поиск и выбранный срез.'));
    count.textContent = shown.length ? `${number(start + 1)}–${number(start + shown.length)} из ${number(data.length)}` : '0 записей';
    paging.classList.toggle('pagination--single', data.length <= size);
    prev.setAttribute('aria-disabled', String(page === 0));
    next.setAttribute('aria-disabled', String(start + size >= data.length));
  }
  prev.onclick = () => { if (page > 0) { page--; draw(); } };
  next.onclick = () => { if ((page + 1) * size < data.length) { page++; draw(); } };
  return {
    element: el('div', '', items, paging),
    update(rows) { data = rows; page = 0; draw(); },
  };
}
