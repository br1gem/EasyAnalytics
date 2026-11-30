import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { base, contextOptions, describeBrowser, engine, launchBrowser } from './browser-runtime.mjs';

const evidence = resolve(process.env.EA_EVIDENCE || 'evidence/current/debug');
const fixtures = fileURLToPath(new URL('./fixtures/', import.meta.url));
const storageKey = 'easyanalytics.session';
const routes = ['overview', 'trends', 'funnel', 'segments', 'data', 'insights'];
const browser = await launchBrowser();
const errors = [];
const external = new Set();
let allowConsoleError = false;
let passed = 0;
const failures = [];

const strip = (value) => value.replace(/[\s\u202f\u00a0]/g, '');
const value = async (locator, expected) => {
  await locator.waitFor({ state: 'visible' });
  assert.equal(strip(await locator.innerText()), strip(expected));
};
const includes = async (locator, expected) => {
  await locator.waitFor({ state: 'visible' });
  const actual = await locator.innerText();
  assert.ok(strip(actual).includes(strip(expected)), `Expected ${JSON.stringify(expected)} in ${JSON.stringify(actual.slice(0, 500))}`);
};

async function test(id, run, options = {}) {
  const context = await browser.newContext(contextOptions({ locale: 'ru-RU', colorScheme: 'light', viewport: { width: 1440, height: 900 }, ...options }));
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === base.origin) return route.continue();
    external.add(url.origin);
    return route.abort('internetdisconnected');
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5500);
  page.on('pageerror', (error) => errors.push([id, error.message]));
  page.on('console', (message) => { if (message.type() === 'error' && !allowConsoleError) errors.push([id, message.text()]); });
  try {
    await run(page, context);
    console.log('PASS', id);
    passed++;
  } catch (error) {
    await mkdir(evidence, { recursive: true });
    await page.screenshot({ path: resolve(evidence, 'failure-' + id + '.png') }).catch(() => {});
    failures.push(id);
    console.error('FAIL', id, error.message, error.stack?.split('\n').slice(1, 4).join('\n'));
  } finally {
    await context.close();
  }
}

async function open(page, path, ready = true) {
  const response = await page.goto(new URL(path, base).href);
  assert.equal(response.status(), 200);
  if (ready) await page.locator('#page-content .panel').first().waitFor();
}
async function nav(page, name) {
  await page.getByRole('navigation').getByRole('link', { name, exact: true }).click();
  await page.locator('#page-content .panel').first().waitFor();
}
async function dates(page, from, to) {
  await page.locator('#date-picker summary').click();
  await page.locator('#filter-from').fill(from);
  await page.locator('#filter-to').fill(to);
  await page.getByRole('button', { name: 'Применить', exact: true }).click();
}
const kpi = (page, key = 'visits') => page.locator('#metric-' + key + '-value');
const tip = (page) => page.locator('.chart__tip');
const dropFile = async (page, csv, name = 'fixture.csv') => {
  const transfer = await page.evaluateHandle(({ csv, name }) => {
    const data = new DataTransfer();
    data.items.add(new File([csv], name, { type: 'text/csv' }));
    return data;
  }, { csv, name });
  await page.locator('.import__drop').dispatchEvent('drop', { dataTransfer: transfer });
  await transfer.dispose();
};
async function apply(page) {
  await page.getByRole('button', { name: 'Начать анализ', exact: true }).click();
  await page.waitForURL((url) => url.pathname.endsWith('/overview.html'));
  await kpi(page).waitFor();
}
const legacy = () => readFile(new URL('./fixtures/two-periods.csv', import.meta.url), 'utf8');

try {
  console.log(describeBrowser(browser));
  if (engine === 'firefox') console.log('NOTE Firefox uses touch and viewport emulation without isMobile.');
  await test('V7-shared-theme', async (page) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await open(page, 'index.html', false);
    const publicTheme = page.locator('#product-theme');
    await publicTheme.waitFor();
    assert.equal(await publicTheme.getAttribute('aria-pressed'), 'true');
    await publicTheme.click();
    assert.equal(await publicTheme.getAttribute('aria-pressed'), 'false');
    await open(page, 'academy.html', false);
    await page.locator('#lesson h2').waitFor();
    assert.equal(await publicTheme.getAttribute('aria-pressed'), 'false');
    await page.evaluate(() => {
      localStorage.setItem('easyanalytics.theme', 'dark');
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    assert.equal(await publicTheme.getAttribute('aria-pressed'), 'true');
    await open(page, 'overview.html');
    const reportTheme = page.locator('#theme-toggle');
    assert.equal(await reportTheme.getAttribute('aria-pressed'), 'true');
    await page.evaluate(() => {
      const save = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, data) {
        if (key === 'easyanalytics.theme') throw new DOMException('Test quota', 'QuotaExceededError');
        return save.call(this, key, data);
      };
    });
    await reportTheme.click();
    assert.equal(await reportTheme.getAttribute('aria-pressed'), 'false');
    await includes(page.locator('#app-notice'), 'Браузер не разрешил сохранить');
  });
  await test('V6-preview-and-filter-draft', async (page) => {
    await open(page, 'data.html');
    const preview = page.locator('.preview');
    await page.locator('#example-1').getByRole('button', { name: 'Открыть пример' }).click();
    await preview.waitFor();
    assert.ok(!(await preview.innerText()).includes('null'));
    await dates(page, '2026-11-01', '2026-11-01');
    await preview.waitFor();
    await preview.getByRole('button', { name: 'Отмена' }).click();
    await dropFile(page, await legacy(), 'own.csv');
    await includes(preview, 'own.csv');
    assert.ok(!(await preview.innerText()).includes('null'));
    await dates(page, '2026-11-02', '2026-11-02');
    await includes(preview, 'own.csv');
    await apply(page);
  });
  await test('V6-rejected-drop-cancels-example', async (page, context) => {
    await open(page, 'data.html');
    let release;
    let started;
    const startedRequest = new Promise((resolve) => { started = resolve; });
    const held = new Promise((resolve) => { release = resolve; });
    const examplesUrl = new URL('data/examples/', base).href;
    await context.route('**/data/examples/*.csv', async (route) => { started(); await held; await route.continue(); });
    try {
      const response = page.waitForResponse((received) => received.url().startsWith(examplesUrl));
      await page.locator('#example-1').getByRole('button', { name: 'Открыть пример' }).click();
      await startedRequest;
      const transfer = await page.evaluateHandle(() => {
        const data = new DataTransfer();
        for (const name of ['first.csv', 'second.csv']) data.items.add(new File(['test'], name));
        return data;
      });
      await page.locator('.import__drop').dispatchEvent('drop', { dataTransfer: transfer });
      await transfer.dispose();
      release();
      await (await response).finished();
      await includes(page.locator('.import__status'), 'Перетащите один файл CSV за раз');
      assert.equal(await page.locator('.preview').isVisible(), false);
    } finally { release(); }
  });
  await test('V6-case-progress', async (page) => {
    await open(page, 'academy.html#lesson-20', false);
    const lesson = page.locator('#lesson');
    await lesson.getByLabel('Конверсия 3–4 ноября, %').fill('11');
    await lesson.getByLabel('Изменение конверсии, п.п.').fill('-10');
    await lesson.getByLabel('Переход с наибольшим снижением').selectOption('4');
    await lesson.getByLabel('Канал с более высокой конверсией').selectOption('Поиск');
    await lesson.getByRole('button', { name: 'Проверить четыре ответа' }).click();
    await includes(lesson.getByRole('status'), '3 из 4');
    await includes(page.locator('#lesson-progress'), '0 из 20');
    await lesson.getByLabel('Конверсия 3–4 ноября, %').fill('10');
    await lesson.getByRole('button', { name: 'Проверить четыре ответа' }).click();
    await includes(lesson.getByRole('status'), 'Все четыре ответа верны');
    await page.reload();
    await includes(page.locator('#lesson-progress'), '1 из 20');
    await includes(lesson, 'Урок 20 из 20');
  });
  await test('V6-public-tours-and-fallback', async (page) => {
    for (const route of ['index', 'academy']) {
      await open(page, route + '.html', false);
      const launch = page.getByRole('button', { name: 'Как пользоваться?' });
      await launch.click();
      const dialog = page.getByRole('dialog');
      await includes(dialog, 'Шаг 1 из 2');
      await page.keyboard.press('Tab');
      assert.ok(await dialog.evaluate((node) => node.contains(document.activeElement)));
      await dialog.getByRole('button', { name: 'Далее' }).click();
      await includes(dialog, 'Шаг 2 из 2');
      if (route === 'index') {
        await page.getByRole('button', { name: 'Период 2' }).click();
        await includes(page.locator('#live-demo'), '13 %');
      }
      await page.setViewportSize({ width: 320, height: 450 });
      await page.evaluate(() => scrollTo(0, 150));
      await page.waitForFunction(() => {
        const box = document.querySelector('.tour-pop').getBoundingClientRect();
        return box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight;
      });
      await page.keyboard.press('Escape');
      assert.ok(await launch.evaluate((node) => node === document.activeElement));
      await launch.click();
      await dialog.getByRole('button', { name: 'Далее' }).click();
      await page.locator(route === 'index' ? '[data-tour-target="demo"]' : '[data-tour-target="lesson"]').evaluate((node) => { node.hidden = true; });
      await dialog.waitFor({ state: 'detached' });
    }
  });
  await test('V6-all-widths', async (page) => {
    for (const width of [320, 360, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: width < 400 ? 450 : 900 });
      for (const route of ['index', 'academy', ...routes]) {
        await open(page, route + '.html', routes.includes(route));
        if (route === 'index') await page.locator('.product-demo__report').waitFor();
        if (route === 'academy') await page.locator('#lesson h2').waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, route + ' at ' + width);
      }
    }
  });
  await test('V6-import-capacity', async (page) => {
    await open(page, 'data.html');
    const header = (await legacy()).split('\n')[0];
    const rows = Array.from({ length: 3000 }, (_, i) => {
      const date = new Date(Date.UTC(2026, 0, 1 + Math.floor(i / 10))).toISOString().slice(0, 10);
      return `${date},Канал ${i % 10},Телефон,1000000000,700000000,400000000,200000000,100000000`;
    });
    const csv = [header, ...rows].join('\n');
    const started = performance.now();
    await dropFile(page, csv, '3000.csv');
    await includes(page.locator('.preview'), '3 000 строк');
    console.log('CSV 3000 rows to visible preview, ms', Math.round(performance.now() - started));
    await dropFile(page, [csv, '2026-11-01,Новый,Телефон,1,0,0,0,0'].join('\n'));
    await page.locator('.import__status').filter({ hasText: 'до 3000 записей' }).waitFor();
    await dropFile(page, 'x'.repeat(1024 * 1024 + 1));
    await page.locator('.import__status').filter({ hasText: 'превышает 1 МиБ' }).waitFor();
    await dropFile(page, csv, '3000.csv');
    await apply(page);
    await includes(page.locator('#source-name'), '3000.csv');
  });
  await test('V5-tour-desktop', async (page) => {
    for (const [route, count] of [['overview', 6], ['funnel', 5], ['segments', 5], ['data', 7], ['insights', 5]]) {
      await open(page, route + '.html');
      const launch = page.getByRole('button', { name: 'Как пользоваться?' });
      await launch.click();
      const pop = page.getByRole('dialog');
      await includes(pop, `Шаг 1 из ${count}`);
      assert.equal(await page.locator('#main').evaluate((node) => Boolean(node.closest('[inert]'))), true);
      await pop.getByRole('button', { name: 'Далее' }).click();
      await pop.getByRole('button', { name: 'Назад' }).click();
      await includes(pop, `Шаг 1 из ${count}`);
      for (let n = 2; n <= count; n++) {
        await pop.getByRole('button', { name: 'Далее' }).click();
        await includes(pop, `Шаг ${n} из ${count}`);
      }
      await pop.getByRole('button', { name: 'Завершить' }).click();
      assert.equal(await page.evaluate((name) => localStorage.getItem('easyanalytics.tour.' + name), route), '1');
      assert.equal(await launch.evaluate((node) => document.activeElement === node), true);
      await launch.click();
      await pop.getByRole('button', { name: 'Пропустить' }).click();
      assert.equal(await pop.isVisible(), false);
    }
  });
  await test('V5-tour-touch-and-practice', async (page) => {
    await open(page, 'trends.html');
    await page.getByRole('button', { name: 'Как пользоваться?' }).tap();
    const pop = page.getByRole('dialog');
    for (let n = 1; n <= 4; n++) {
      const box = await pop.boundingBox();
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 390 && box.y + box.height <= 844);
      await pop.getByRole('button', { name: 'Далее' }).tap();
    }
    await includes(pop, 'Шаг 5 из 6');
    await page.getByRole('combobox', { name: 'Метрика' }).selectOption('cr');
    const chart = page.locator('.chart__viewport');
    await chart.focus();
    await page.keyboard.press('ArrowRight');
    await chart.locator('.chart__tip').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    assert.equal(await pop.isVisible(), false);
    assert.equal(await page.getByRole('button', { name: 'Как пользоваться?' }).evaluate((node) => document.activeElement === node), true);
  }, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  await test('V5-academy-resume-and-isolation', async (page) => {
    await open(page, 'data.html');
    await page.locator('#example-1 button').click();
    await apply(page);
    const stored = await page.evaluate((key) => sessionStorage.getItem(key), storageKey);
    await open(page, 'academy.html#lesson-14', false);
    await page.getByLabel('Подтверждения', { exact: true }).fill('150');
    await includes(page.locator('.academy-exercise__result'), '15 %');
    await page.getByRole('button', { name: '200 заявок' }).click();
    await page.getByRole('link', { name: 'Следующий урок' }).click();
    await page.locator('#lesson').filter({ hasText: 'Урок 15 из 20' }).waitFor();
    await open(page, 'academy.html', false);
    await includes(page.locator('#lesson'), 'Урок 15 из 20');
    await includes(page.locator('#lesson-progress'), '1 из 20');
    assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), storageKey), stored);
    await page.getByRole('button', { name: 'Сбросить прогресс' }).click();
    await includes(page.locator('#lesson-progress'), '0 из 20');
  });
  await test('V4-landing-academy-library', async (page) => {
    await open(page, 'index.html', false);
    await includes(page.locator('#live-demo'), '10 %');
    await page.getByRole('button', { name: 'Период 2' }).click();
    await includes(page.locator('#live-demo'), '13 %');
    await page.getByRole('link', { name: 'Войти в сервис' }).click();
    await value(kpi(page), '35 082');
    await page.getByText('Что означает общая конверсия?', { exact: true }).press('Enter');
    await page.getByRole('link', { name: 'Разобрать в Академии' }).click();
    await page.getByLabel('Подтверждения').fill('200');
    await includes(page.locator('.academy-exercise__result'), '20 %');
    await page.getByRole('button', { name: '5%', exact: true }).click();
    await page.reload();
    await includes(page.locator('#lesson-progress'), '1 из 20');
    await page.getByRole('link', { name: 'Обзор', exact: true }).click();
    await value(kpi(page), '35 082');
    await nav(page, 'Мои данные');
    const download = page.waitForEvent('download');
    await page.locator('#example-1').getByRole('link').click();
    assert.equal((await download).suggestedFilename(), '01_first_analysis.csv');
    await page.locator('#example-1 button').click();
    await apply(page);
    await value(kpi(page), '1 000');
    await value(kpi(page, 'cr'), '10 %');
    await nav(page, 'Мои данные');
    await page.locator('#example-3 button').click();
    await page.locator('.import__issues').waitFor();
    await includes(page.locator('.source-summary'), '01_first_analysis.csv');
    await page.locator('#example-2 button').click();
    await includes(page.locator('.preview'), 'заменит активный набор');
    await page.getByRole('button', { name: 'Применить 03–04.11.2026' }).click();
    await value(kpi(page), '600');
    await value(kpi(page, 'confirmed_bookings'), '60');
    await value(kpi(page, 'cr'), '10 %');
    await includes(page.locator('#metric-cr-delta'), '−10 п.п.');
    await nav(page, 'Мои данные');
    await page.locator('#example-2 button').click();
    await apply(page);
    await value(kpi(page), '1 000');
    await value(kpi(page, 'confirmed_bookings'), '140');
    await value(kpi(page, 'cr'), '14 %');
  });
  await test('V3-first-visit', async (page) => {
    await open(page, 'overview.html');
    const welcome = page.getByRole('region', { name: 'От посещения до подтверждённой записи' });
    await includes(welcome, 'Загрузить свои данные');
    await value(kpi(page, 'visits'), '35 082');
    await includes(page.locator('.report-insight'), 'с 15,67 % до 13,84 %');
    const metrics = await page.locator('.kpis').boundingBox();
    assert.ok(metrics.y + metrics.height < 844);
    await welcome.getByRole('button', { name: 'Посмотреть пример' }).click();
    assert.equal(await welcome.isVisible(), false);
    await page.reload();
    await value(kpi(page, 'cr'), '13,84 %');
    assert.equal(await welcome.isVisible(), false);
  }, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await test('V3-first-import', async (page) => {
    await open(page, 'overview.html');
    await page.getByRole('link', { name: 'Загрузить свои данные' }).click();
    const workflow = page.locator('#import');
    await includes(workflow, 'Скачать шаблон CSV');
    await workflow.getByText('Поля и пример таблицы').click();
    assert.equal(await workflow.getByRole('table', { name: 'Поля CSV' }).locator('tbody tr').count(), 8);
    await page.locator('#csv-file').setInputFiles(resolve(fixtures, 'two-periods.csv'));
    await includes(page.locator('.preview'), '2 канала');
    await includes(page.locator('.preview'), '1 устройство');
    await page.getByRole('button', { name: 'Начать анализ', exact: true }).click();
    await value(kpi(page), '580');
    await value(kpi(page, 'confirmed_bookings'), '120');
    await includes(page.locator('#import-confirmation'), 'two-periods.csv');
    await page.reload();
    await value(kpi(page), '580');
    assert.equal(await page.locator('#import-confirmation').isVisible(), false);
    assert.equal(await page.locator('#welcome').isVisible(), false);
    await page.getByRole('link', { name: 'Посмотреть потери в воронке' }).click();
    await includes(page.locator('#source-name'), 'two-periods.csv');
    await includes(page.locator('.funnel-list'), '580');
  });
  await test('V3-source-feedback', async (page, context) => {
    await open(page, 'data.html');
    await page.locator('#csv-file').setInputFiles(resolve(fixtures, 'two-periods.csv'));
    await apply(page);
    await includes(page.locator('#import-confirmation'), 'two-periods.csv');
    await page.evaluate((key) => {
      sessionStorage.removeItem(key);
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    }, storageKey);
    await page.locator('#source-name').filter({ hasText: 'Демонстрационный набор' }).waitFor();
    assert.equal(await page.locator('#import-confirmation').isVisible(), false);
    await nav(page, 'Мои данные');
    await page.locator('#csv-file').setInputFiles(resolve(fixtures, 'two-periods.csv'));
    await apply(page);
    await nav(page, 'Мои данные');
    await context.route(new URL('data/demo.json', base).href, (route) => route.fulfill({ status: 503, body: '{}' }));
    allowConsoleError = true;
    try {
      await page.getByRole('button', { name: 'Вернуться к демоданным' }).click();
      await page.locator('.source-summary__status').filter({ hasText: 'Не удалось открыть' }).waitFor();
      await includes(page.locator('.source-summary__status'), 'Ваши данные по-прежнему доступны');
      await includes(page.locator('.source-summary'), 'two-periods.csv');
    } finally { allowConsoleError = false; }
  });
  await test('V3-accurate-summary', async (page) => {
    await open(page, 'data.html');
    const header = (await legacy()).split('\n')[0];
    const csv = (counts) => [header, ...['2026-11-01', '2026-11-02'].map((date) =>
      [date, 'organic', 'mobile', ...counts].join(','))].join('\n');
    await dropFile(page, csv([300, 150, 60, 60, 60]), 'relative.csv');
    await apply(page);
    await dates(page, '2026-11-02', '2026-11-02');
    await includes(page.locator('.report-insight'), 'Самая высокая доля потерь');
    await includes(page.locator('.report-insight'), 'Открытие → заполнение');
    await nav(page, 'Мои данные');
    await dropFile(page, csv([100, 100, 100, 100, 100]), 'steady.csv');
    await apply(page);
    await dates(page, '2026-11-02', '2026-11-02');
    await includes(page.locator('.report-insight'), 'Нет заметных изменений');
    await includes(page.locator('#coverage'), 'Сравнение с периодом');
  });
  await test('S1-I04', async (page) => {
    await open(page, 'overview.html');
    await value(kpi(page), '35 082');
    await value(kpi(page, 'confirmed_bookings'), '4 856');
    await page.getByRole('button', { name: '7 дней' }).click();
    await page.getByRole('combobox', { name: 'Канал', exact: true }).selectOption('paid');
    await page.getByRole('combobox', { name: 'Устройство', exact: true }).selectOption('mobile');
    await page.getByRole('button', { name: 'Применить', exact: true }).click();
    await value(kpi(page), '1 631');
    await includes(page.locator('#coverage'), '16 нояб – 22 нояб 2026');
    assert.equal(new URL(page.url()).searchParams.get('device'), 'mobile');
    await page.goBack();
    assert.equal(await page.locator('#filter-channel').inputValue(), '');
    await page.goForward();
    await value(kpi(page), '1 631');
    await nav(page, 'Динамика показателей');
    assert.equal(await page.locator('#filter-channel').inputValue(), 'paid');
    await includes(page.locator('.stat-strip'), '1 631');
    await open(page, 'trends.html?from=2026-10-31&to=2026-11-29&channel=paid');
    await includes(page.locator('.stat-strip'), '12 108');
    await open(page, 'overview.html?from=2026-02-30&to=2026-11-29&channel=paid');
    await includes(page.locator('#app-notice'), 'Параметры ссылки');
    await value(kpi(page), '12 108');
  });
  await test('S2', async (page) => {
    await open(page, 'funnel.html');
    await includes(page.locator('.funnel-detail'), '18 921');
    await includes(page.locator('.funnel-detail'), '53,93 %');
    await page.getByRole('button', { name: /Подтвердили запись/ }).click();
    await includes(page.locator('.funnel-detail'), '64,15 %');
    await includes(page.locator('.funnel-detail'), '2 714');
    await includes(page.locator('.funnel-alert'), '−9,42 п.п.');
    await page.getByRole('link', { name: 'Открыть выводы' }).click();
    await page.locator('.observation__details summary').first().click();
    await includes(page.locator('.observations'), 'Что проверить');
    await includes(page.locator('.observations'), '73,57 % → 64,15 %');
  });
  await test('S3', async (page) => {
    await open(page, 'data.html');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Скачать шаблон CSV' }).click();
    assert.equal((await downloadPromise).suggestedFilename(), 'easyanalytics-template.csv');
    await page.locator('#csv-file').setInputFiles(resolve(fixtures, 'two-periods.csv'));
    await includes(page.locator('.preview'), '4 строк');
    await includes(page.locator('.source-summary'), 'Демонстрационный набор');
    await apply(page);
    await value(kpi(page), '580');
    await value(kpi(page, 'confirmed_bookings'), '120');
    await page.reload();
    await value(kpi(page), '580');
    await dates(page, '2026-11-02', '2026-11-02');
    await value(kpi(page), '320');
    await value(kpi(page, 'confirmed_bookings'), '68');
    await includes(page.locator('#coverage'), '1 ноября 2026');
    await nav(page, 'Каналы и устройства');
    await includes(page.locator('.segment-chart'), '170');
    assert.equal(await page.evaluate((key) => JSON.parse(sessionStorage.getItem(key)).source.rows.length, storageKey), 4);
  });
  await test('S4-I06', async (page) => {
    await open(page, 'data.html');
    await page.locator('#csv-file').setInputFiles(resolve(fixtures, 'two-periods.csv'));
    await apply(page);
    await nav(page, 'Мои данные');
    await dropFile(page, await readFile(resolve(fixtures, 'invalid-date.csv'), 'utf8'), 'invalid-date.csv');
    await includes(page.locator('.import__issues'), 'Запись 2 · date');
    await includes(page.locator('.source-summary'), 'two-periods.csv');
    for (const [file, field] of [['invalid-duplicate.csv', 'date + channel + device'], ['invalid-nesting.csv', 'confirmed_bookings']]) {
      await page.locator('#csv-file').setInputFiles(resolve(fixtures, file));
      await includes(page.locator('.import__issues'), field);
    }
    const chooserPromise = page.waitForEvent('filechooser');
    const picker = page.getByRole('button', { name: 'Выбрать файл' });
    await picker.focus();
    await page.keyboard.press('Enter');
    await (await chooserPromise).setFiles(resolve(fixtures, 'two-periods.csv'));
    await page.getByRole('button', { name: 'Отмена', exact: true }).click();
    await includes(page.locator('.import__status'), 'Загрузка отменена');
    await includes(page.locator('.source-summary'), 'two-periods.csv');
    await page.getByRole('button', { name: 'Вернуться к демоданным' }).click();
    await page.locator('.source-summary__name').getByText('Демонстрационный набор', { exact: true }).waitFor();
    await includes(page.locator('.source-summary'), 'Демонстрационный набор');
  });
  await test('S5-I07', async (page) => {
    await open(page, 'insights.html');
    await page.getByRole('link', { name: 'К калькулятору' }).click();
    assert.equal(new URL(page.url()).hash, '#scenario');
    const input = page.getByRole('spinbutton', { name: 'Целевая конверсия, %' });
    const slider = page.getByRole('slider', { name: 'Шкала целевой конверсии' });
    await input.fill('10');
    await page.getByRole('spinbutton', { name: 'Доход за подтверждение, ₽' }).fill('1500');
    assert.equal(await slider.inputValue(), '10');
    await includes(page.locator('.scenario__result'), '3 508');
    await includes(page.locator('.scenario__result'), '−1 348');
    await includes(page.locator('.scenario__result'), '−2 022 000 ₽'.replace('−', '-'));
    await slider.focus();
    await page.keyboard.press('End');
    assert.equal(await input.inputValue(), '100');
    await page.getByRole('button', { name: 'Сбросить сценарий' }).click();
    await includes(page.locator('.scenario__result'), '4 856');
    await input.fill('101');
    await includes(page.locator('#scenario-error'), 'от 0 до 100 %');
    await page.locator('#theme-toggle').focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    await page.locator('#menu-toggle').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Обзор');
    await page.keyboard.press('Enter');
    await value(kpi(page), '35 082');
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
  }, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await test('I01-I03', async (page) => {
    await open(page, 'overview.html');
    const chart = page.locator('.chart__viewport');
    await page.locator('.chart__svg').waitFor();
    const box = await chart.boundingBox();
    await page.mouse.move(box.x + 52, box.y + 120);
    await includes(tip(page), '951');
    await includes(tip(page), '1 октября 2026');
    await includes(tip(page), '1 009');
    await page.getByRole('button', { name: 'Подтверждения', exact: true }).click();
    assert.equal(await page.locator('[data-metric="confirmed_bookings"]').getAttribute('aria-pressed'), 'true');
    await chart.focus();
    await page.keyboard.press('Home');
    await includes(tip(page), '130');
    await includes(tip(page), '159');
    await page.keyboard.press('End');
    await includes(tip(page), '29 ноября 2026');
    await includes(tip(page), '134');
    await page.keyboard.press('Escape');
    assert.equal(await tip(page).isVisible(), false);
    await page.locator('.chart__table > summary').click();
    await includes(page.getByRole('table', { name: 'Дневные значения' }), 'Подтверждения');
    await includes(page.getByRole('table', { name: 'Дневные значения' }).locator('tbody tr').first(), '130');
    await nav(page, 'Динамика показателей');
    await page.getByRole('combobox', { name: 'Метрика' }).selectOption('cr');
    await page.getByRole('button', { name: 'Столбцы' }).click();
    assert.equal(await page.locator('.chart__bar--now').count(), 30);
    assert.equal(await page.locator('.chart__bar--past').count(), 30);
    await page.getByRole('button', { name: 'Сравнение с предыдущим периодом' }).click();
    assert.equal(await page.locator('.chart__bar--past').count(), 0);
    await page.locator('.chart__viewport').focus();
    await page.keyboard.press('Home');
    await includes(tip(page), '13,67 %');
    assert.equal(await tip(page).locator('.chart__tip-row').count(), 1);
    await page.getByRole('button', { name: '7 дней' }).click();
    await page.locator('.chart__bar--now').first().waitFor();
    assert.equal(await page.locator('.chart__bar--now').count(), 7);
    assert.equal(await page.locator('.chart__bar--past').count(), 0);
  });
  await test('I02-touch', async (page) => {
    await open(page, 'overview.html');
    const chart = page.locator('.chart__viewport');
    await page.locator('.chart__svg').waitFor();
    await chart.tap({ position: { x: 65, y: 100 } });
    await includes(tip(page), 'Дата закреплена');
    const c = await chart.boundingBox();
    const t = await tip(page).boundingBox();
    assert.ok(t.x >= c.x && t.x + t.width <= c.x + c.width);
    await chart.focus();
    await page.keyboard.press('Escape');
    assert.equal(await tip(page).isVisible(), false);
  }, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await test('I05', async (page) => {
    await open(page, 'segments.html');
    await page.getByRole('combobox', { name: 'Показатель' }).selectOption('cr');
    await includes(page.locator('.segment-list__row').first(), 'Прямые переходы');
    await page.getByRole('button', { name: 'Устройства', exact: true }).click();
    assert.equal(await page.locator('.segment-list__row').count(), 2);
    await page.getByRole('button', { name: 'Каналы', exact: true }).click();
    await page.getByText('Показатели по группам', { exact: true }).click();
    await page.getByRole('link', { name: 'Анализировать · Платный трафик' }).click();
    await includes(page.locator('#slice-caption'), 'Платный трафик');
    await includes(page.locator('.funnel-list li').first(), '12 108');
    await nav(page, 'Мои данные');
    await includes(page.getByRole('table', { name: 'Итоги по источнику и срезу' }), '12 108');
    await page.getByText('Просмотр таблицы', { exact: true }).click();
    await includes(page.locator('.pagination'), '1–25 из 60');
    await page.getByRole('button', { name: 'Далее' }).click();
    await includes(page.locator('.pagination'), '26–50 из 60');
    await page.getByRole('button', { name: 'Весь набор', exact: true }).click();
    await includes(page.locator('.pagination'), '1–25 из 720');
    await page.getByRole('searchbox').fill('несуществующий сегмент');
    await includes(page.locator('#page-content'), 'Записей нет');
    assert.equal(new URL(page.url()).searchParams.get('channel'), 'paid');
    await nav(page, 'Обзор');
    await value(kpi(page), '12 108');
  });
  await test('I08-responsive', async (page) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const width of [320, 390, 768, 1024, 1440, 1920, 720]) {
      await page.setViewportSize({ width, height: width === 720 ? 450 : 900 });
      for (const route of routes) {
        await open(page, route + '.html');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, route + ' at ' + width);
        const theme = page.locator('#theme-toggle');
        assert.equal(await theme.evaluate((node) => getComputedStyle(node).transitionDuration), '0s');
        await theme.click();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, route + ' in second theme at ' + width);
      }
    }
    await page.setViewportSize({ width: 320, height: 820 });
    await open(page, 'data.html');
    await page.locator('#menu-toggle').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'menu-toggle');
    await page.getByRole('button', { name: 'Фильтры', exact: true }).click();
    await dates(page, '2026-11-29', '2026-10-31');
    await includes(page.locator('#filter-error'), 'Укажите обе даты');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'filter-from');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  });
  await test('I09', async (page) => {
    await open(page, 'data.html');
    const header = (await legacy()).split('\n')[0];
    const name = 'Длинное название ' + 'а'.repeat(52);
    const edge = [
      ['2026-11-01', name, 'mobile', 1e9, 8e8, 6e8, 4e8, 2e8],
      ['2026-11-02', name, 'mobile', 0, 0, 0, 0, 0],
      ['2026-11-04', name, 'mobile', 1e9, 8e8, 6e8, 4e8, 2e8],
      ['2026-11-01', '<span>Текст</span>', 'mobile', 2, 1, 0, 0, 0],
      ['2026-11-04', '<span>Текст</span>', 'mobile', 1, 0, 0, 0, 0],
    ];
    await dropFile(page, header + '\n' + edge.map((row) => row.join(',')).join('\n'), 'edge.csv');
    await includes(page.locator('.preview'), '<span>Текст</span>');
    assert.equal(await page.locator('.preview td span').count(), 0);
    await apply(page);
    await value(kpi(page), '2 000 000 003');
    await includes(page.locator('#coverage'), '2 из 4 полных дней');
    await page.locator('.chart__svg').waitFor();
    assert.equal(await page.locator('.chart__line--now').count(), 0);
    assert.equal(await page.locator('.chart__point--now').count(), 2);
    await page.locator('.chart__table > summary').click();
    assert.equal(await page.getByRole('table', { name: 'Дневные значения' }).locator('tbody tr').nth(1).locator('td').innerText(), '—');
    await page.locator('#filter-channel').selectOption(name);
    await page.getByRole('button', { name: 'Применить', exact: true }).click();
    await dates(page, '2026-11-02', '2026-11-02');
    await value(kpi(page), '0');
    await value(kpi(page, 'cr'), '—');
    await nav(page, 'Воронка конверсии');
    await includes(page.locator('.empty'), '0 посещений');
    assert.doesNotMatch(await page.locator('#page-content').innerText(), /NaN|Infinity/);
  });
  await test('I09-long-range', async (page) => {
    await open(page, 'data.html');
    const header = (await legacy()).split('\n')[0];
    const days = Array.from({ length: 366 }, (_, day) => {
      const date = new Date(Date.UTC(2024, 0, 1 + day)).toISOString().slice(0, 10);
      return `${date},direct,mobile,100,75,60,45,30`;
    });
    await dropFile(page, [header, ...days].join('\n'), 'leap-year.csv');
    await apply(page);
    await nav(page, 'Динамика показателей');
    await page.getByRole('button', { name: 'Весь период', exact: true }).click();
    await page.getByRole('button', { name: 'Столбцы' }).click();
    assert.equal(await page.locator('.chart__bar--now').count(), 366);
    assert.equal(await page.locator('.chart__bar--past').count(), 0);
    await page.locator('.chart__viewport').focus();
    await page.keyboard.press('Home');
    await includes(tip(page), '1 января 2024');
    await page.keyboard.press('End');
    await includes(tip(page), '31 декабря 2024');
  });
  await test('I10-network', async (page, context) => {
    const types = new Map();
    const cdp = engine === 'chromium' ? await context.newCDPSession(page) : null;
    if (cdp) {
      await cdp.send('Network.enable');
      cdp.on('Network.responseReceived', ({ response }) => types.set(new URL(response.url).pathname, response.mimeType));
    } else {
      console.log('SKIP Network CDP: this engine has no CDP. Checking Playwright responses instead.');
      page.on('response', (response) => types.set(new URL(response.url()).pathname, response.headers()['content-type']));
    }
    for (const route of routes) await open(page, route + '.html');
    assert.match(types.get(base.pathname + 'data/demo.json'), /^application\/json\b/);
    assert.match(types.get(base.pathname + 'assets/css/main.css'), /^text\/css\b/);
    assert.match(types.get(base.pathname + 'assets/js/pages/overview.js'), /javascript/);
    const accessibility = await page.locator('body').ariaSnapshot();
    assert.match(accessibility, /navigation "Разделы"/);
    assert.match(accessibility, /heading "Выводы и сценарии" \[level=1\]/);
    assert.deepEqual([...external], []);
    console.log(cdp ? 'CDP observed' : 'Playwright observed', types.size, 'local resources');
  });
  await test('recovery-quota-and-fetch', async (page, context) => {
    await page.addInitScript(({ key }) => {
      if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, '{bad');
      const original = Storage.prototype.setItem;
      Object.defineProperty(Storage.prototype, 'setItem', {
        value(k, data) {
          if (k === key && JSON.parse(data).source.type === 'import') throw new DOMException('Test quota', 'QuotaExceededError');
          return original.call(this, k, data);
        },
      });
    }, { key: storageKey });
    await open(page, 'data.html');
    await includes(page.locator('#app-notice'), 'Сохранённые данные повреждены');
    await page.locator('#csv-file').setInputFiles(resolve(fixtures, 'two-periods.csv'));
    await page.getByRole('button', { name: 'Начать анализ', exact: true }).click();
    await includes(page.locator('.import__status'), 'Активный набор сохранён');
    await includes(page.locator('.source-summary'), 'Демонстрационный набор');
    const failDemo = (route) => route.fulfill({ status: 503, body: '{}' });
    const demoUrl = new URL('data/demo.json', base).href;
    await context.route(demoUrl, failDemo);
    allowConsoleError = true;
    try {
      await open(page, 'overview.html', false);
      await includes(page.locator('#loading'), 'Не удалось загрузить демоданные');
      await context.unroute(demoUrl, failDemo);
      let resume;
      const held = new Promise((resolve) => { resume = resolve; });
      const delayDemo = async (route) => { await held; await route.continue(); };
      await context.route(demoUrl, delayDemo);
      const retry = page.getByRole('button', { name: 'Повторить загрузку' });
      try {
        await retry.click();
        assert.ok(await retry.isDisabled(), 'Retry must disable until the request settles');
      } finally { resume(); }
      await value(kpi(page), '35 082');
    } finally { allowConsoleError = false; }
  });
  await test('import-wins-over-stale-restore', async (page, context) => {
    await open(page, 'data.html');
    const csv = await legacy();
    await dropFile(page, csv, 'first.csv');
    await apply(page);
    await nav(page, 'Мои данные');
    let release;
    let started;
    const requestStarted = new Promise((resolve) => { started = resolve; });
    const waitForRelease = new Promise((resolve) => { release = resolve; });
    const demoUrl = new URL('data/demo.json', base).href;
    await context.route(demoUrl, async (route) => { started(); await waitForRelease; await route.continue(); });
    try {
      await page.getByRole('button', { name: 'Вернуться к демоданным' }).click();
      await requestStarted;
      await dates(page, '2026-11-02', '2026-11-02');
      await dropFile(page, csv, 'second.csv');
      await includes(page.locator('.preview'), 'second.csv');
      const responsePromise = page.waitForResponse(demoUrl);
      release();
      await (await responsePromise).finished();
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await includes(page.locator('.source-summary'), 'first.csv');
      await includes(page.locator('.preview'), 'second.csv');
      await apply(page);
      await includes(page.locator('#source-name'), 'second.csv');
    } finally { release(); }
  });
  await test('no-js', async (page) => {
    await open(page, 'overview.html', false);
    await includes(page.locator('noscript'), 'включите JavaScript');
    await page.getByRole('navigation').getByRole('link', { name: 'Динамика показателей' }).click();
    await value(page.getByRole('heading', { level: 1 }), 'Динамика показателей');
  }, { javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
  assert.deepEqual(errors, []);
  assert.deepEqual(failures, []);
  assert.deepEqual([...external], []);
  console.log('Total:', passed, 'groups · no uncaught page errors or outside requests');
} finally {
  await browser.close();
}
