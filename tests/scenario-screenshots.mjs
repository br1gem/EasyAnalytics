import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { base, describeBrowser, engine, launchBrowser } from './browser-runtime.mjs';

const directory = resolve(process.env.EA_EVIDENCE || 'evidence/current/states');
await mkdir(directory, { recursive: true });
const browser = await launchBrowser();
console.log(describeBrowser(browser));
const page = await browser.newPage({ locale: 'ru-RU', viewport: { width: 1440, height: 900 } });
const consoleErrors = [];
page.on('pageerror', (error) => consoleErrors.push(error.message));
page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
const open = (name) => page.goto(new URL(name, base).href);
const shot = (name) => page.screenshot({ path: resolve(directory, name + '.png'), animations: 'disabled', caret: 'hide' });
try {
  await open('data.html');
  await page.locator('#example-1 button').click();
  await page.locator('.preview').waitFor();
  await shot('state-import-preview');
  await page.locator('#example-3 button').click();
  await page.locator('.import__issues').waitFor();
  await page.locator('.import__issues').scrollIntoViewIfNeeded();
  await shot('state-import-error');
  await page.locator('#example-2 button').click();
  await page.getByRole('button', { name: /Применить 03/ }).click();
  await page.waitForURL(/overview\.html/);
  await page.locator('#metric-cr-value').waitFor();
  await shot('state-import-applied');
  await open('trends.html');
  await page.locator('#filter-channel').selectOption('Реклама');
  await page.getByRole('button', { name: 'Применить', exact: true }).click();
  await page.locator('#slice-caption').filter({ hasText: 'Реклама' }).waitFor();
  await page.getByRole('combobox', { name: 'Метрика' }).selectOption('cr');
  await page.locator('.chart__viewport').focus();
  await page.keyboard.press('ArrowRight');
  await page.locator('.chart__tip').waitFor();
  await shot('state-filter-and-chart');
  if (engine === 'chromium') {
    const devtools = await page.context().newCDPSession(page);
    await devtools.send('DOM.enable');
    const { root } = await devtools.send('DOM.getDocument');
    const svg = await devtools.send('DOM.querySelector', { nodeId: root.nodeId, selector: '.chart__svg' });
    assert.ok(svg.nodeId);
    console.log('CDP Elements confirmed the chart SVG');
  } else {
    console.log('SKIP CDP Elements: engine has no CDP');
    await page.locator('.chart__svg').waitFor();
  }
  await open('funnel.html');
  await page.getByRole('button', { name: /Подтвердили запись/ }).click();
  await shot('state-funnel-transition');
  await open('insights.html#scenario');
  await page.getByRole('spinbutton', { name: 'Целевая конверсия, %' }).fill('12');
  await page.getByRole('spinbutton', { name: 'Доход за подтверждение, ₽' }).fill('1500');
  await shot('state-scenario');
  await page.getByRole('button', { name: 'Как пользоваться?' }).click();
  await shot('state-tour');
  await open('academy.html#lesson-20');
  await page.getByLabel('Конверсия 3–4 ноября, %').waitFor();
  await shot('state-academy-case');
  for (const theme of ['light', 'dark']) {
    const ratios = await page.evaluate((name) => {
      document.documentElement.dataset.theme = name;
      const css = getComputedStyle(document.documentElement);
      const L = (six) => six.replace('#', '').match(/.{2}/g).map((hex) => parseInt(hex,16)/255)
        .map((n) => n <= 0.04045 ? n/12.92 : ((n + 0.055)/1.055)**2.4)
        .reduce((sum,n,i) => sum+n*[0.2126,0.7152,0.0722][i],0);
      const rgb = (token) => css.getPropertyValue('--'+token).trim().replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3');
      return [['ink','surface'],['muted','surface'],['muted','canvas'],['on-accent','accent'],['focus','surface'],
        ['focus','canvas'],['chart-current','surface'],['chart-previous','surface']].map(([a,b]) => {
          const v = [L(rgb(a)),L(rgb(b))].sort((x,y) => y-x);
          return [a,b, Number(((v[0]+.05)/(v[1]+.05)).toFixed(2))];
        });
    }, theme);
    for (const [a,b,ratio] of ratios) {
      assert.ok(ratio >= (/^(focus|chart)/.test(a) ? 3 : 4.5));
      console.log(theme, a, b, ratio + ':1');
    }
  }
  assert.deepEqual(consoleErrors, []);
  console.log('8 scenario screenshots, no Console errors');
} finally { await browser.close(); }
