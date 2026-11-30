import { DataError, MAX_BYTES, parseCsv, validateRows } from '../core/data.js';

export async function loadDemo({ reload = false } = {}) {
  const response = await fetch(new URL('../../../data/demo.json', import.meta.url), { cache: reload ? 'reload' : 'default' });
  if (!response.ok) throw new Error('Ошибка загрузки демо.');
  return { type: 'demo', name: 'Демоданные', rows: validateRows(await response.json()) };
}

export async function readCsvFile(file) {
  if (file.size > MAX_BYTES) throw new DataError('Размер файла превышает 1 МиБ.');
  const bytes = await file.arrayBuffer();
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new DataError('Сохраните файл в кодировке UTF-8.'); }
  return parseCsv(text);
}

async function fetchExample(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error('Ошибка загрузки учебного CSV.');
  return response;
}

export async function loadExampleFile(path, name) {
  const response = await fetchExample(path);
  return new File([await response.blob()], name);
}

export async function loadExampleRows(path) {
  const response = await fetchExample(path);
  return parseCsv(await response.text());
}
