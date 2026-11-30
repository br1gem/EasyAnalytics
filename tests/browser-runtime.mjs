import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const engines = {
  chrome: 'chromium',
  chromium: 'chromium',
  firefox: 'firefox',
  webkit: 'webkit',
};

export const browserName = process.env.EA_BROWSER || 'chrome';
export const engine = Object.hasOwn(engines, browserName) ? engines[browserName] : null;
export const headed = process.env.EA_HEADED === '1';
export const base = new URL(process.env.EA_PREFIX || '/', process.env.EA_ORIGIN || 'http://127.0.0.1:8000');

export async function launchBrowser() {
  if (!engine) throw new Error('EA_BROWSER должен иметь значение chrome, chromium, firefox или webkit.');
  const entry = process.env.EA_PLAYWRIGHT;
  if (!entry) throw new Error('Укажите путь к установленному Playwright в EA_PLAYWRIGHT, например node_modules/playwright/index.mjs.');
  const { [engine]: browserType } = await import(pathToFileURL(resolve(entry)).href).catch((cause) => {
    throw new Error('Не удалось прочитать Playwright по пути EA_PLAYWRIGHT.', { cause });
  });
  if (!browserType) throw new Error(`Указанный Playwright не предоставляет движок ${engine}.`);
  try {
    return await browserType.launch({ channel: browserName === 'chrome' ? 'chrome' : undefined, headless: !headed });
  } catch (cause) {
    throw new Error(`Не удалось запустить ${browserName}. Проверьте наличие локального браузера.`, { cause });
  }
}

export function describeBrowser(browser) {
  return `${browserName} ${browser.version()} · ${headed ? 'headed' : 'headless'} · ${base.href}`;
}

export function contextOptions(options) {
  if (engine === 'firefox') {
    const { isMobile, ...supported } = options;
    return supported;
  }
  return options;
}
