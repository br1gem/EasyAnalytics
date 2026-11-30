import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

import { base, contextOptions, describeBrowser, engine, launchBrowser } from './browser-runtime.mjs';

const directory = resolve(process.env.EA_EVIDENCE || 'evidence/current/screens');
const browser = await launchBrowser();
const errors = [];
const routes = ['index', 'academy', 'overview', 'trends', 'funnel', 'segments', 'data', 'insights'];
await mkdir(directory, { recursive: true });

try {
  console.log(describeBrowser(browser));
  if (engine === 'firefox') console.log('NOTE Firefox uses touch and viewport emulation without isMobile.');
  for (const theme of ['light', 'dark']) {
    for (const [size, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
      const context = await browser.newContext(contextOptions({
        colorScheme: theme, viewport: { width, height }, isMobile: size === 'mobile', hasTouch: size === 'mobile', locale: 'ru-RU',
      }));
      try {
        const page = await context.newPage();
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
        for (const route of routes) {
          const response = await page.goto(new URL(route + '.html', base).href);
          assert.equal(response.status(), 200);
          await page.locator(route === 'index' ? '.product-demo__report' : route === 'academy' ? '#lesson h2' : '#page-content .panel').first().waitFor();
          if (['overview', 'trends'].includes(route)) {
            await page.locator('.chart__svg').waitFor();
            const clipped = await page.locator('.chart__svg').evaluate((svg) => [...svg.querySelectorAll('.chart__tick')]
              .some((label) => {
                const { x, width } = label.getBBox();
                return x < -1 || x + width > svg.viewBox.baseVal.width + 1;
              }));
            assert.equal(clipped, false, route + ' has clipped chart labels');
          }
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
          if (route === 'data') {
            const records = page.locator('.report-details');
            await records.evaluate((node) => { node.open = true; });
            const columns = await page.locator('table').last().locator('thead .table__dimension').evaluateAll(
              (cells) => cells.map((cell) => cell.getBoundingClientRect().width));
            assert.ok(columns.every((column) => column >= 118));
            await records.evaluate((node) => { node.open = false; });
          }
          await page.screenshot({ path: resolve(directory, route + '-' + size + '-' + theme + '.png'), fullPage: true, animations: 'disabled', caret: 'hide' });
          console.log(route, size, theme, response.status());
        }
      } finally {
        await context.close();
      }
    }
  }
  assert.deepEqual(errors, []);
  console.log('32 screenshots, no clipping or console errors');
} finally {
  await browser.close();
}
