import { fileName, validateRows } from '../core/data.js';

export const STORAGE = 'easyanalytics.session';

export function readSession(raw) {
  if (raw === null) return { source: null, filter: null };
  try {
    const { version, source, filter } = JSON.parse(raw);
    if (version !== 1 || !source || !['demo', 'import'].includes(source.type)) throw new Error();
    if (source.type === 'demo') return { source: null, filter };
    return { source: { type: 'import', name: fileName(source.name), rows: validateRows(source.rows) }, filter };
  } catch { return { damaged: true, source: null, filter: null }; }
}

export function persist(source, filter) {
  const savedSource = source.type === 'import' ? source : { type: 'demo' };
  sessionStorage.setItem(STORAGE, JSON.stringify({ version: 1, source: savedSource, filter }));
}
