import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('../../site/', import.meta.url));
const assets = join(site, 'assets/js');
const reports = ['overview', 'trends', 'funnel', 'segments', 'data', 'insights'];
const read = (file) => readFileSync(file, 'utf8');

function modules(folder) {
  return readdirSync(folder, { withFileTypes: true })
    .flatMap((entry) => entry.isDirectory() ? modules(join(folder, entry.name)) : [join(folder, entry.name)]);
}

test('internal ES imports resolve without cycles or upward dependencies from pure modules', () => {
  const active = new Set();
  const complete = new Set();
  function visit(file) {
    if (complete.has(file)) return;
    const name = relative(assets, file);
    assert.ok(!active.has(file), `Import cycle at ${name}`);
    active.add(file);
    for (const [, specifier] of read(file).matchAll(/^(?:import|export)\s+[^\n]*?\bfrom\s+['"]([^'"]+)['"]/gm)) {
      assert.match(specifier, /^\.{1,2}\//);
      const dependency = join(dirname(file), specifier);
      const layer = relative(assets, dependency).split('/')[0];
      if (name.startsWith('core/')) assert.equal(layer, 'core', name);
      if (name.startsWith('analytics/')) assert.ok(['core', 'analytics'].includes(layer), name);
      if (name.startsWith('ui/') || name.startsWith('app/')) assert.notEqual(layer, 'pages', name);
      assert.ok(existsSync(dependency), specifier);
      visit(dependency);
    }
    active.delete(file);
    complete.add(file);
  }
  modules(assets).forEach(visit);
});

test('eight standalone HTML documents share navigation and resolve local resources', () => {
  const pages = ['index', 'academy', ...reports];
  const titles = new Set();
  assert.deepEqual(readdirSync(site).filter((name) => name.endsWith('.html')).sort(), pages.map((page) => page + '.html').sort());
  for (const page of pages) {
    const file = join(site, page + '.html');
    const html = read(file);
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1];
    assert.ok(title && !titles.has(title), page);
    titles.add(title);
    assert.match(html, /<html lang="ru">/);
    assert.equal([...html.matchAll(/<h1\b/g)].length, 1, page);
    assert.match(html, /<main\b/);
    assert.match(html, /<noscript>/);
    assert.match(html, /href="#main"/);
    assert.match(html, /Content-Security-Policy.*default-src 'self'.*base-uri 'none'/);
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(ids).size, ids.length, page);
    const references = [...html.matchAll(/\s(?:href|src)="([^"]+)"/g)].map((match) => match[1]);
    for (const reference of references) {
      const [path, fragment] = reference.split('#');
      assert.ok(!/^\/|^[\w-]+:/i.test(path), reference);
      if (path) assert.ok(existsSync(join(site, path)), `${page}: ${reference}`);
      if (!path && fragment) assert.ok(ids.includes(fragment), `${page}: ${reference}`);
    }
    if (reports.includes(page)) {
      const links = [...html.matchAll(/<a class="nav__link" href="([^"]+)"[^>]*>/g)];
      assert.deepEqual(links.slice(0, reports.length).map((match) => match[1]), reports.map((route) => route + '.html'));
      assert.deepEqual(links.filter((match) => match[0].includes('aria-current="page"')).map((match) => match[1]), [page + '.html']);
    }
  }
});
