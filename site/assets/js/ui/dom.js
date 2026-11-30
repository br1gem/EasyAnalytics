export const byId = (id) => document.getElementById(id);

export function el(tag, className = '', ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter((child) => child != null));
  return node;
}

export function icon(name) {
  return svg('svg', { class: 'icon', 'aria-hidden': 'true' },
    svg('use', { href: `assets/icons/ui.svg#${name}` }));
}

export function svg(tag, attrs, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

export function button(label, className = 'button') {
  const node = el('button', className, label);
  node.type = 'button';
  return node;
}

export function link(label, href, className = 'text-link', arrow = true) {
  const node = el('a', className, label, arrow ? icon('arrow') : null);
  node.href = href;
  return node;
}

export function panel(title, description, ...children) {
  const header = el('header', 'panel__head', el('div', '', el('h2', '', title),
    description ? el('p', 'muted', description) : null));
  return el('section', 'panel', header, ...children);
}

export function select(label, choices, value) {
  const control = el('select');
  for (const [key, text] of choices) {
    const option = el('option', '', text);
    option.value = key;
    control.append(option);
  }
  control.value = value;
  return { control, field: el('label', 'field', el('span', '', label), control) };
}

export function choice(label, options, selected, onChange) {
  const group = el('div', 'choice');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  for (const [key, text] of options) {
    const control = button(text, '');
    control.setAttribute('aria-pressed', String(key === selected));
    control.addEventListener('click', () => {
      for (const item of group.children) item.setAttribute('aria-pressed', String(item === control));
      onChange(key);
    });
    group.append(control);
  }
  return group;
}

export function reportDetails(label, ...content) {
  return el('details', 'panel report-details', el('summary', '', label), ...content);
}
