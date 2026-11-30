import { button, el } from './dom.js';
import { tours } from './tour-steps.js';

const page = location.pathname.split('/').at(-1)?.replace(/\.html$/, '') || 'index';
const launch = document.querySelector('[data-tour-launch]');
const steps = tours[page];

if (launch && steps) {
  const key = 'easyanalytics.tour.' + page;
  const layer = el('div', 'tour-mask');
  const spot = el('div', 'tour-mask__spot');
  layer.append(spot);
  layer.setAttribute('aria-hidden', 'true');
  const title = el('h2');
  title.id = 'tour-title';
  const description = el('p');
  description.id = 'tour-description';
  const counter = el('p', 'muted');
  const previous = button('Назад');
  const next = button('Далее', 'button button--primary');
  const skip = button('Пропустить', 'button button--quiet');
  const pop = el('section', 'tour-pop', counter, title, description,
    el('div', 'tour-pop__actions', skip, previous, next));
  pop.tabIndex = -1;
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-labelledby', title.id);
  pop.setAttribute('aria-describedby', description.id);
  let index = 0;
  let target;
  let active = false;
  let practical = false;
  let raf = 0;
  const locked = new Set();
  const observer = new ResizeObserver(schedule);
  const changes = new MutationObserver(() => {
    if (!active) return;
    const updated = find(steps[index][0]);
    if (updated && updated !== target) show(index);
    else if (!updated) show(index);
    else schedule();
  });
  const status = el('span', 'sr-only');
  status.setAttribute('role', 'status');
  launch.after(status);

  function unlock() {
    locked.forEach((node) => { node.inert = false; });
    locked.clear();
  }

  function lock() {
    unlock();
    let path = practical ? target : null;
    for (let container = path?.parentElement ?? document.body; container; container = container.parentElement) {
      for (const child of container.children) {
        if (child === path || child === pop || child === layer || child.inert) continue;
        child.inert = true;
        locked.add(child);
      }
      if (container === document.body) break;
      path = container;
    }
  }

  function find(ids) {
    for (const id of ids.split('|')) {
      const nodes = document.querySelectorAll(`[data-tour-target="${id}"]`);
      const visible = [...nodes].find((node) => node.getClientRects().length);
      if (visible) return visible;
    }
    return null;
  }

  function position() {
    if (!active || !target) return;
    const rect = target.getBoundingClientRect();
    const w = document.documentElement.clientWidth;
    const h = window.innerHeight;
    const left = Math.max(0, rect.left - 4);
    const top = Math.max(0, rect.top - 4);
    const right = Math.min(w, rect.right + 4);
    const bottom = Math.min(h, rect.bottom + 4);
    Object.assign(spot.style, { left: left + 'px', top: top + 'px',
      width: Math.max(0, right - left) + 'px', height: Math.max(0, bottom - top) + 'px' });
    const pw = pop.offsetWidth;
    const ph = pop.offsetHeight;
    const side = w - right >= pw + 20 ? right + 12 : left >= pw + 20 ? left - pw - 12 : null;
    const y = side != null ? top : bottom + ph + 20 <= h ? bottom + 12 : top - ph - 12;
    pop.style.left = Math.max(8, Math.min(w - pw - 8, side ?? left)) + 'px';
    pop.style.top = Math.max(8, Math.min(h - ph - 8, y < 8 && side == null ? h - ph - 8 : y)) + 'px';
  }

  function schedule() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(position);
  }

  function close(completed = false, message = '') {
    active = false;
    observer.disconnect();
    changes.disconnect();
    unlock();
    pop.remove();
    layer.remove();
    if (completed) {
      try { localStorage.setItem(key, '1'); } catch { /* The tour remains available. */ }
      launch.dataset.tourCompleted = 'true';
    }
    status.textContent = message;
    launch.focus();
  }

  function show(value, direction = 1) {
    let found;
    while (value >= 0 && value < steps.length) {
      found = find(steps[value][0]);
      if (found) break;
      value += direction;
    }
    if (!found) {
      close(false, 'Эта область сейчас недоступна. Экскурсию можно запустить снова.');
      return;
    }
    index = value;
    target = found;
    const [, heading, copy, canInteract] = steps[index];
    practical = Boolean(canInteract);
    counter.textContent = `Шаг ${index + 1} из ${steps.length}`;
    title.textContent = heading;
    description.textContent = copy;
    previous.disabled = index === 0;
    next.textContent = index === steps.length - 1 ? 'Завершить' : 'Далее';
    pop.setAttribute('aria-modal', String(!practical));
    lock();
    target.scrollIntoView({ block: 'center', behavior: 'instant' });
    if (target.getBoundingClientRect().height > innerHeight - pop.offsetHeight - 30) {
      target.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
    observer.disconnect();
    observer.observe(target);
    observer.observe(pop);
    position();
    pop.focus({ preventScroll: true });
  }

  try { if (localStorage.getItem(key)) launch.dataset.tourCompleted = 'true'; } catch { /* Optional progress. */ }
  launch.onclick = () => {
    if (active) return;
    active = true;
    document.body.append(layer, pop);
    show(0);
    if (active) changes.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'open'] });
  };
  previous.onclick = () => show(index - 1, -1);
  next.onclick = () => index === steps.length - 1 ? close(true) : show(index + 1);
  skip.onclick = () => close();
  window.addEventListener('resize', schedule);
  window.addEventListener('scroll', schedule, true);
  document.addEventListener('keydown', (event) => {
    if (!active) return;
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (event.key !== 'Tab') return;
    const collect = (node) => [...node.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]')]
      .filter((item) => item.getClientRects().length && !item.closest('[inert]'));
    const items = [...collect(pop), ...(practical ? collect(target) : [])];
    if (!items.length) return;
    const current = items.indexOf(document.activeElement);
    const nextIndex = current < 0 ? (event.shiftKey ? items.length - 1 : 0)
      : (current + (event.shiftKey ? -1 : 1) + items.length) % items.length;
    event.preventDefault();
    items[nextIndex].focus();
  });
}
