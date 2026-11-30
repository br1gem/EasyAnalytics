import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIELDS, parseCsv, validateRows } from '../../site/assets/js/core/data.js';
import { dateShift, previousWindow, validDate } from '../../site/assets/js/core/dates.js';
import { defaultFilter } from '../../site/assets/js/core/filters.js';
import { parseFilter } from '../../site/assets/js/app/filter-url.js';
import { readSession } from '../../site/assets/js/app/session.js';
import { readCsvFile } from '../../site/assets/js/app/source.js';
import { observations } from '../../site/assets/js/analytics/observations.js';
import { scenario } from '../../site/assets/js/analytics/scenario.js';
import { summarize, funnel, analyze, segments, change } from '../../site/assets/js/analytics/metrics.js';

const fixture = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const sample = (values, date = '2026-11-01', channel = 'organic', device = 'mobile') =>
  Object.fromEntries(FIELDS.map((field, i) => [field, [date, channel, device, ...values][i]]));
const demo = () => JSON.parse(fixture('../../site/data/demo.json'));
const stages = (result) => FIELDS.slice(3).map((key) => result[key]);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`);
const header = 'date,channel,device,visits,form_opens,booking_starts,booking_submissions,confirmed_bookings';

test('weighted rates, all transitions, and changes agree with the hand calculation', () => {
  const totals = summarize([sample([1000, 420, 210, 90, 45]), sample([500, 240, 150, 100, 65], undefined, 'paid')]);
  assert.deepEqual(stages(totals), [1500, 660, 360, 190, 110]);
  near(totals.cr, 110 / 15);
  const steps = funnel(totals);
  assert.deepEqual(steps.slice(1).map((step) => step.loss), [840, 300, 170, 80]);
  near(steps[2].lossRate, 300 / 660 * 100);
  near(change(4.5, 6.2, true).delta, -1.7);
  assert.deepEqual(change(120, 100), { delta: 20, relative: 20 });
  assert.deepEqual(change(120, 0), { delta: 120, relative: null });
  assert.equal(change(0, null).delta, null);
});

test('coverage distinguishes a real zero, missing pairs, and empty aggregates', () => {
  const rows = [sample([0, 0, 0, 0, 0], '2026-11-01'), sample([2, 1, 1, 1, 1], '2026-11-03'), sample([5, 3, 2, 2, 1], '2026-11-01', 'paid')];
  assert.equal(summarize([]).visits, null);
  assert.equal(summarize(rows.slice(0, 1)).cr, null);
  const result = analyze(rows, { from: '2026-11-01', to: '2026-11-03', channel: 'organic', device: null });
  assert.equal(result.current.daily[0].metrics.visits, 0);
  assert.equal(result.current.daily[1].metrics, null);
  assert.equal(result.current.complete, false);
  assert.equal(result.comparable, false);
  const combined = analyze(rows, { from: '2026-11-03', to: '2026-11-03', channel: null, device: null });
  assert.equal(combined.current.total.visits, 2);
  assert.equal(combined.current.daily[0].metrics, null);
  assert.deepEqual(observations(combined), []);
  assert.equal(analyze(rows, { from: '2026-11-01', to: '2026-11-01', channel: 'none', device: null }).current.total.visits, null);
});

test('UTC range arithmetic covers month, year, leap day, and single-day windows', () => {
  assert.equal(validDate('2024-02-29'), true);
  assert.equal(validDate('2026-02-29'), false);
  assert.equal(validDate('2026-2-01'), false);
  assert.equal(dateShift('2024-03-01', -1), '2024-02-29');
  assert.deepEqual(previousWindow('2026-01-01', '2026-01-01'), { from: '2025-12-31', to: '2025-12-31' });
  assert.deepEqual(previousWindow('2026-11-01', '2026-11-30'), { from: '2026-10-02', to: '2026-10-31' });
});

test('CSV accepts BOM, quoted separators, escaped quotes, CRLF, semicolon, and reordered headers', () => {
  const csv = '\ufeff' + FIELDS.toReversed().join(';') + '\r\n1;2;3;4;5;desktop;"Paid; ""A""";2026-11-01\r\n';
  assert.deepEqual(parseCsv(csv), [sample([5, 4, 3, 2, 1], undefined, 'Paid; "A"', 'desktop')]);
  assert.equal(parseCsv(header + '\n2026-11-01,"Поиск, сайт",mobile,10,5,4,3,2\n')[0].channel, 'Поиск, сайт');
  assert.equal(parseCsv(header + '\n2026-11-01,Поиск,desktop,0,0,0,0,0')[0].visits, 0);
});

test('CSV rejects malformed format, duplicates, missing cells, invalid dates and nesting', () => {
  const row = '2026-11-01,organic,mobile,5,4,3,2,1';
  for (const bad of [row.replace('11-01', '02-30'), row.replace(',5,', ',5e0,'), row.replace(',5,', ',5.0,'),
    row.replace(',5,', ',,'), row.replace(',5,', ', -1,'), row.replace(',5,', ',1000000001,'), row.replace(',5,', ',2,'),
    row.replace('organic', '"organic"x'), row.replace('organic', '"org\nanic"'), row + '\n\n' + row, row + '\n' + row,
    row + ',10', row.replace('mobile', ''), row.replace('mobile', 'x'.repeat(81))]) {
    assert.throws(() => parseCsv(header + '\n' + bad), { name: 'DataError' });
  }
  assert.throws(() => parseCsv(header), /нет записей/i);
  assert.throws(() => parseCsv(header.replace('device', 'channel') + '\n' + row));
  assert.throws(() => parseCsv(header.replace('device', 'unknown') + '\n' + row));
  assert.throws(() => parseCsv(''), /заголовок/i);
});

test('file preflight and UTF-8 decoding reject oversized and broken inputs', async () => {
  await assert.rejects(readCsvFile({ size: 1048577 }), /1 МиБ/);
  await assert.rejects(readCsvFile(new Blob([new Uint8Array([0xc3, 0x28])])), /UTF-8/);
  assert.throws(() => validateRows(Array(3001).fill({})), /3000/);
  assert.throws(() => validateRows([sample([1, 1, 1, 1, 1], '2024-01-01'), sample([1, 1, 1, 1, 1], '2025-01-01')]), /366/);
});

test('import text remains verbatim data; persisted schema is checked again', () => {
  const label = '<span>Название</span>';
  const rows = parseCsv(header + '\n2026-11-01,' + label + ',mobile,5,4,3,2,1');
  assert.equal(rows[0].channel, label);
  assert.equal(readSession('{').damaged, true);
  assert.equal(readSession(JSON.stringify({ version: 1, source: { type: 'import', name: 'one.csv', rows } })).source.rows[0].channel, label);
  assert.equal(readSession(JSON.stringify({ version: 1, source: { type: 'import', name: 'one.csv', rows: [{ ...rows[0], visits: -3 }] } })).damaged, true);
});

test('deterministic demo matches all four independently specified totals', () => {
  const rows = validateRows(demo());
  assert.equal(rows.length, 720);
  assert.equal(rows[0].date, '2026-09-01');
  assert.equal(rows.at(-1).date, '2026-11-29');
  assert.equal(rows[6].visits, 0);
  const filters = defaultFilter(rows);
  assert.deepEqual(filters, { from: '2026-10-31', to: '2026-11-29', channel: null, device: null });
  const all = analyze(rows, filters);
  const paid = analyze(rows, { ...filters, channel: 'paid' });
  assert.equal(all.comparable, true);
  assert.deepEqual(stages(all.previous.total), [29254, 13417, 8567, 6231, 4584]);
  assert.deepEqual(stages(all.current.total), [35082, 16161, 10349, 7570, 4856]);
  assert.deepEqual(stages(paid.previous.total), [8176, 3895, 2506, 1857, 1321]);
  assert.deepEqual(stages(paid.current.total), [12108, 5783, 3734, 2777, 1275]);
  assert.equal(parseCsv(fixture('../../site/data/template.csv')).length, 4);
});

test('segment order, comparison rules, and scenario bounds', () => {
  const rows = demo();
  const result = analyze(rows, defaultFilter(rows));
  assert.equal(segments(result.current.rows, 'channel', 'visits')[0].name, 'paid');
  assert.equal(segments(result.current.rows, 'device', 'cr').length, 2);
  assert.ok(observations(result).some((item) => item.id === 'transition' && item.index === 4));
  assert.deepEqual(scenario({ visits: 10000, confirmed_bookings: 450 }, 6.2, 1500), { projected: 620, delta: 170, revenue: 930000, revenueDelta: 255000 });
  assert.equal(scenario({ visits: 10000, confirmed_bookings: 450 }, 0, null).delta, -450);
  assert.equal(scenario({ visits: 0, confirmed_bookings: 0 }, 6, 0), null);
  assert.equal(scenario({ visits: 1, confirmed_bookings: 1 }, 101, 0), null);
});

test('URL filters accept real segments named all and reject incomplete or unknown queries', () => {
  const rows = [sample([100, 50, 40, 30, 20], '2026-11-03', 'all')];
  assert.equal(parseFilter('?from=2026-11-03&to=2026-11-03&channel=all', rows).filter.channel, 'all');
  assert.equal(parseFilter('?channel=all', rows).invalid, true);
  assert.equal(parseFilter('?from=2026-11-03&to=2026-11-03&foo=bar', rows).invalid, true);
  assert.equal(parseFilter('', rows).invalid, false);
});

test('inclusive observation thresholds use the exact ratios of the counts', () => {
  const prior = '2026-11-01';
  const current = '2026-11-02';
  const filter = { from: current, to: current, channel: null, device: null };
  const rows = [sample([100, 90, 80, 70, 56], prior), sample([100, 90, 80, 70, 57], current)];
  assert.ok(observations(analyze(rows, filter)).some(({ id }) => id === 'cr'));
  const groups = [
    sample([100, 90, 80, 70, 56], prior), sample([100, 90, 80, 70, 56], prior, 'paid'),
    sample([100, 90, 80, 70, 56], current), sample([100, 90, 80, 70, 58], current, 'paid'),
  ];
  assert.ok(observations(analyze(groups, filter)).some(({ id }) => id === 'segments'));
});

test('decimal scenario rounds an exact half up', () => {
  const total = { visits: 250, confirmed_bookings: 150 };
  assert.equal(scenario(total, 64.6, null).projected, 162);
  assert.equal(scenario(total, 64.59999999999, null).projected, 161);
  assert.equal(scenario(total, 1e-24, null).projected, 0);
});

test('Academy CSV examples match the workbook and reject the impossible funnel', () => {
  const load = (name) => parseCsv(fixture('../../site/data/examples/' + name));
  const first = summarize(load('01_first_analysis.csv'));
  assert.deepEqual(stages(first), [1000, 600, 400, 200, 100]);
  assert.equal(first.cr, 10);
  assert.equal(funnel(first).at(-1).rate, 50);
  const rows = load('02_compare_periods.csv');
  near(summarize(rows).cr, 14);
  const report = analyze(rows, { from: '2026-11-03', to: '2026-11-04', channel: null, device: null });
  assert.deepEqual([report.current.total.visits, report.current.total.confirmed_bookings, report.current.total.cr], [600, 60, 10]);
  assert.deepEqual([report.previous.total.visits, report.previous.total.confirmed_bookings, report.previous.total.cr], [400, 80, 20]);
  assert.equal(funnel(report.current.total).at(-1).rate, 25);
  assert.equal(funnel(report.previous.total).at(-1).rate, 50);
  assert.throws(() => load('03_invalid_example.csv'));
});

test('template covers every observed pair on every day, even without a prior period', () => {
  const rows = parseCsv(fixture('../../site/data/template.csv'));
  const result = analyze(rows, defaultFilter(rows, 0));
  assert.equal(result.current.complete, true);
  assert.equal(result.comparable, false);
  assert.ok(observations(result).some(({ id }) => id === 'loss-absolute'));
  assert.ok(observations(result).some(({ id }) => id === 'loss'));
  assert.ok(!observations(result).some(({ id }) => ['cr', 'traffic', 'transition'].includes(id)));
});

test('current observations keep volume, rate and eligible channel gaps independent', () => {
  const rows = [
    sample([300, 150, 60, 60, 50]),
    sample([100, 100, 100, 20, 0], undefined, 'paid'),
  ];
  const items = observations(analyze(rows, defaultFilter(rows, 0)));
  assert.equal(items.find(({ id }) => id === 'loss-absolute').index, 1);
  assert.equal(items.find(({ id }) => id === 'loss').index, 3);
  assert.equal(items.find(({ id }) => id === 'segments').best.name, 'organic');
  assert.deepEqual(observations(analyze(rows, { ...defaultFilter(rows, 0), to: '2026-11-02' })), []);
});
