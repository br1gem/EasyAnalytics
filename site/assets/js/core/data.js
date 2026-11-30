import { dayCount, validDate } from './dates.js';

export const FIELDS = Object.freeze(['date', 'channel', 'device', 'visits', 'form_opens', 'booking_starts', 'booking_submissions', 'confirmed_bookings']);
export const COUNTS = FIELDS.slice(3);
export const MAX_BYTES = 1024 * 1024;
const MAX_ROWS = 3000;
const CONTROL = /\p{Cc}/u;

export class DataError extends Error {
  constructor(message, issues = [], count = issues.length) {
    super(message);
    this.name = 'DataError';
    this.issues = issues;
    this.count = count;
  }
}

function validLabel(value) {
  return typeof value === 'string' && !CONTROL.test(value) && value.trim().length > 0 && [...value.trim()].length <= 80;
}

export function validateRows(rows, { csv = false } = {}) {
  if (!Array.isArray(rows) || !rows.length) throw new DataError('В файле нет записей.');
  if (rows.length > MAX_ROWS) throw new DataError('Допускается до 3000 записей.');
  const keys = new Set();
  const issues = [];
  let failures = 0;
  let from = '9999-12-31';
  let to = '0001-01-01';
  const addIssue = (line, field, reason) => {
    failures++;
    if (issues.length < 20) issues.push({ line, field, reason });
  };
  const normalized = [];
  for (const [index, row] of rows.entries()) {
    const line = index + (csv ? 2 : 1);
    if (!row || Object.keys(row).length !== FIELDS.length || !FIELDS.every((key) => Object.hasOwn(row, key))) {
      addIssue(line, 'Структура', 'Проверьте число и названия полей.');
      continue;
    }
    const before = failures;
    if (!validDate(row.date)) addIssue(line, 'date', 'Укажите существующую дату в формате ГГГГ-ММ-ДД.');
    for (const field of ['channel', 'device']) {
      if (!validLabel(row[field])) addIssue(line, field, 'Нужно от 1 до 80 символов без управляющих знаков.');
    }
    const record = { date: row.date, channel: String(row.channel).trim(), device: String(row.device).trim() };
    for (const field of COUNTS) {
      const raw = row[field];
      const n = csv && /^\d+$/.test(raw) ? Number(raw) : raw;
      if (!Number.isSafeInteger(n) || n < 0 || n > 1_000_000_000) addIssue(line, field, 'Укажите целое число от 0 до 1 000 000 000.');
      record[field] = n;
    }
    if (failures !== before) continue;
    for (let i = 1; i < COUNTS.length; i++) {
      const field = COUNTS[i];
      if (record[field] > record[COUNTS[i - 1]]) addIssue(line, field, 'Значение превышает предыдущий этап.');
    }
    const key = JSON.stringify([record.date, record.channel, record.device]);
    if (keys.has(key)) addIssue(line, 'date + channel + device', 'Такая комбинация уже встречалась.');
    keys.add(key);
    if (failures !== before) continue;
    normalized.push(record);
    if (record.date < from) from = record.date;
    if (record.date > to) to = record.date;
  }
  if (failures) throw new DataError('Исправьте ошибки в CSV и выберите файл снова.', issues, failures);
  if (dayCount(from, to) > 366) throw new DataError('Диапазон набора ограничен 366 календарными днями.');
  // The row and value limits also cap each aggregate at 3 × 10¹².
  return normalized;
}

function scan(text, delimiter) {
  const rows = [];
  let row = [];
  let cell = '';
  let state = 'start';
  const finishCell = () => {
    row.push(cell);
    cell = '';
    state = 'start';
  };
  const finishRow = () => {
    finishCell();
    rows.push(row);
    row = [];
    if (rows.length > MAX_ROWS + 2) throw new DataError('Допускается до 3000 записей.');
  };
  const malformed = () => new DataError(`Запись ${rows.length + 1}, поле ${row.length + 1}. Проверьте кавычки и разделители.`);

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (state === 'quoted') {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else state = 'closed';
      continue;
    }
    if (char === delimiter) finishCell();
    else if (char === '\n' || (char === '\r' && text[i + 1] === '\n')) {
      if (char === '\r') i++;
      finishRow();
    } else if (char === '"' && state === 'start') state = 'quoted';
    else if (char === '"' || char === '\r' || state === 'closed') throw malformed();
    else { cell += char; state = 'plain'; }
  }
  if (state === 'quoted') throw malformed();
  if (row.length || state !== 'start') finishRow();
  if (rows.at(-1)?.length === 1 && rows.at(-1)[0] === '') rows.pop();
  return rows;
}

export function parseCsv(input) {
  const text = input.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const delimiters = [',', ';'].filter((separator) => {
    try {
      const header = scan(first, separator)[0] ?? [];
      return header.length === FIELDS.length && FIELDS.every((key) => header.includes(key));
    } catch { return false; }
  });
  if (delimiters.length !== 1) throw new DataError('Заголовок должен содержать восемь полей шаблона. Используйте один разделитель: запятую или точку с запятой.');
  const [header, ...rows] = scan(text, delimiters[0]);
  return validateRows(rows.map((row) => row.length === header.length
    ? Object.fromEntries(header.map((key, index) => [key, row[index]]))
    : null), { csv: true });
}

export function fileName(name) {
  if (typeof name !== 'string') return 'Импорт.csv';
  const clean = name.split(/[/\\]/).at(-1).replace(/\p{Cc}/gu, '').trim();
  return [...clean].slice(0, 180).join('') || 'Импорт.csv';
}
