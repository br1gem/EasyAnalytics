import { button, el, link } from '../ui/dom.js';
import { bindTheme } from '../ui/theme.js';
import { caseExercise, exercise } from './academy-exercises.js';
import { lessons, modules } from './academy-lessons.js';

bindTheme(document.getElementById('product-theme'));
const key = 'easyanalytics.academy.v5';
const previousLessons = [1, 3, 14, 12, 16, 7, 19];
let last = 1;
let done = new Set();
try {
  const raw = localStorage.getItem(key);
  const legacy = JSON.parse(localStorage.getItem('easyanalytics.academy') ?? '[]');
  const saved = raw ? JSON.parse(raw) : Array.isArray(legacy) ? legacy.map((n) => previousLessons[n - 1]) : [];
  last = Number(localStorage.getItem(key + '.last')) || 1;
  if (!lessons[last - 1]) last = 1;
  if (Array.isArray(saved)) done = new Set(saved.filter((n) => Number.isInteger(n) && n >= 1 && n <= lessons.length));
} catch { /* Start with an empty progress list. */ }
const nav = document.getElementById('lesson-nav');
const article = document.getElementById('lesson');
const progress = document.getElementById('lesson-progress');
function save() {
  try { localStorage.setItem(key, JSON.stringify([...done])); } catch { /* Keep progress for this visit. */ }
  progress.textContent = `Пройдено ${done.size} из ${lessons.length}`;
}
function show(focus = false) {
  const requested = Number(location.hash.match(/^#lesson-(\d+)$/)?.[1]) || last;
  const id = lessons[requested - 1] ? requested : 1;
  last = id;
  try { localStorage.setItem(key + '.last', String(id)); } catch { /* Stay on the current lesson. */ }
  const [title, question, text, example, action, path, prompt, answers, correct, reasoning] = lessons[id - 1];
  nav.replaceChildren(...modules.map(([module, from, to]) => {
    const group = el('details', 'academy-module', el('summary', '', module));
    group.open = id >= from && id <= to;
    for (let n = from; n <= to; n++) {
      const anchor = link(`${n}. ${lessons[n - 1][0]}${done.has(n) ? ' ✓' : ''}`, '#lesson-' + n, '', false);
      anchor.dataset.lesson = n;
      if (n === id) anchor.setAttribute('aria-current', 'step');
      group.append(anchor);
    }
    return group;
  }));
  const heading = el('h2', '', question);
  heading.tabIndex = -1;
  const feedback = el('p');
  feedback.setAttribute('role', 'status');
  const complete = () => {
    done.add(id);
    save();
    nav.querySelector(`[data-lesson="${id}"]`).textContent = `${id}. ${title} ✓`;
  };
  const choices = answers?.map((answer, i) => {
    const control = button(answer);
    control.onclick = () => {
      feedback.textContent = (i === correct ? 'Верно. ' : 'Попробуйте ещё раз. ') + reasoning;
      if (i === correct) complete();
    };
    return control;
  });
  const actionLink = link(action, path);
  if (id === 20) actionLink.download = '02_compare_periods.csv';
  article.replaceChildren(el('p', 'muted', `Урок ${id} из ${lessons.length} · ${title}`), heading, el('p', '', text),
    el('p', 'academy-example', example), ...[exercise(id)].filter(Boolean), actionLink,
    id === 20 ? caseExercise(path, complete) : el('section', 'academy-quiz', el('h3', '', prompt), el('div', 'import__actions', ...choices), feedback),
    id < lessons.length ? link('Следующий урок', '#lesson-' + (id + 1), 'button button--primary')
      : link('Вернуться к отчётам', 'overview.html', 'button button--primary'));
  if (focus) heading.focus();
}
document.getElementById('lesson-reset').onclick = () => { done.clear(); save(); show(); };
window.addEventListener('hashchange', () => show(true));
progress.textContent = `Пройдено ${done.size} из ${lessons.length}`;
show();
