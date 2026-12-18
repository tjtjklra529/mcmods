// Run with Node and jsdom. Add --firefox for the offline keyboard and mobile pass.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = path.resolve(process.env.MCMODS_HOME_SNAPSHOT || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8');
const code = read('assets/filter.js');
const origin = 'https://mcmods.esmp.app';
const project = '/projects/cinder-tyrant/';
const jar = '10267477', source = '10267488';

function test(address, run) {
  const url = new URL(address, origin);
  const {window: w} = new JSDOM(read(url.pathname.slice(1) + 'index.html'), {url, runScripts: 'outside-only'});
  const doc = w.document, input = doc.querySelector('[name=q]');
  const start = w.history.length;
  w.history.replaceState({probe: 1}, '', url);
  let clicks = 0;
  doc.addEventListener('click', event => { event.preventDefault(); clicks++; });
  function type(value) {
    input.focus();
    input.value = value;
    input.dispatchEvent(new w.Event('input', {bubbles: true}));
    assert.equal(doc.activeElement, input);
  }
  function submit() {
    assert.equal(input.form.dispatchEvent(new w.Event('submit', {bubbles: true, cancelable: true})), false);
    return doc.activeElement;
  }
  try {
    w.eval(code);
    run({type, submit, doc, loc: w.location});
    assert.equal(w.history.length, start);
    assert.equal(w.history.state.probe, 1);
    assert.equal(clicks, 0);
  } finally { w.close(); }
}

test(project + '?keep=yes#file-' + jar, ({type, submit, doc, loc}) => {
  type(source);
  assert.equal(loc.hash, '#files');
  type('');
  assert.equal(loc.hash, '#file-' + jar);
  type(source);
  assert.equal(submit(), doc.querySelector('#file-' + source + ' a.button'));
  assert.equal(loc.hash, '#file-' + source);
  assert.equal(new URL(loc).searchParams.get('keep'), 'yes');
  type('');
  assert.equal(loc.hash, '#file-' + source);
  type('Quilt');
  assert.equal(submit(), doc.querySelector('[data-record]:not([hidden]) h3'));
  type('no-file-has-this-name');
  assert.equal(submit(), doc.querySelector('[data-empty]'));
  assert.equal(loc.hash, '#files');
});
test(project + '?q=' + source + '#file-' + jar, ({loc, doc}) => {
  assert.equal(loc.hash, '#files');
  assert.equal(doc.activeElement, doc.body);
});
test(project + '#main', ({type, submit, loc}) => {
  type(jar);
  assert.ok(submit().href.endsWith('/download/' + jar));
  assert.equal(loc.hash, '#main');
});
test('/#projects', ({type, submit, doc, loc}) => {
  type(jar);
  assert.ok(submit().href.endsWith('/download/' + jar));
  type('cinder');
  assert.equal(submit(), doc.querySelector('[data-record]:not([hidden]) h3 a'));
  assert.equal(loc.hash, '#projects');
});
for (const [section, id] of [['server-plugins', '10227676'], ['resource-packs', '10228927']]) {
  test('/' + section + '/', ({type, submit, loc}) => {
    type(id);
    assert.ok(submit().href.endsWith('/download/' + id));
    assert.equal(loc.hash, '#file-' + id);
  });
}
console.log('Search focus, fragments, unrelated state and no automatic clicks passed.');

async function firefoxCheck() {
  const {firefox} = require(process.env.MCMODS_PLAYWRIGHT || 'playwright-core');
  const browser = await firefox.launch({headless: true, proxy: {server: 'http://127.0.0.1:9'},
    firefoxUserPrefs: {'network.prefetch-next': false, 'network.dns.disablePrefetch': true,
      'network.predictor.enabled': false, 'network.captive-portal-service.enabled': false,
      'network.connectivity-service.enabled': false}});
  try {
    const errors = [];
    const context = await browser.newContext({serviceWorkers: 'block', acceptDownloads: false,
      reducedMotion: 'reduce', viewport: {width: 320, height: 480}});
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      const file = path.resolve(root, decodeURIComponent(url.pathname.slice(1)) + (url.pathname.endsWith('/') ? 'index.html' : ''));
      if (url.origin !== origin || route.request().method() !== 'GET' || !file.startsWith(root + path.sep) || !fs.existsSync(file)) {
        errors.push(url.href);
        return route.abort();
      }
      await route.fulfill({path: file});
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('download', () => errors.push('Download triggered'));
    const search = page.locator('[name=q]');
    for (const [width, height] of [[320, 480], [390, 844], [1192, 820]]) {
      await page.setViewportSize({width, height});
      await page.goto(origin + '/#projects');
      await page.goto(origin + project + '#file-' + jar);
      const oldLength = await page.evaluate(() => history.length);
      const positions = [];
      for (const [query, selector] of [[source, '#file-' + source + ' a.button'], [jar, '#file-' + jar + ' a.button'],
               ['Quilt', '[data-record]:not([hidden]) h3'], ['no-file-has-this-name', '[data-empty]']]) {
        await search.fill(query);
        assert.ok(await search.evaluate(q => document.activeElement === q));
        await search.press('Enter');
        await page.waitForFunction(sel => document.activeElement.matches(sel), selector, {timeout: 3000});
        const edges = await page.evaluate(() => {
          const box = document.activeElement.getBoundingClientRect();
          return [Math.floor(box.top), Math.ceil(box.bottom)];
        });
        assert.ok(edges[0] >= 0 && edges[0] < edges[1] && edges[1] <= height, query + ' at ' + edges);
        positions.push(edges);
      }
      assert.equal(await page.evaluate(() => history.length), oldLength);
      await page.goBack();
      assert.equal(page.url(), origin + '/#projects');
      await search.fill(jar);
      await search.press('Enter');
      await page.waitForFunction(id => document.activeElement.href?.endsWith('/download/' + id), jar, {timeout: 3000});
      console.log(width + 'x' + height, 'source, primary, multiple, empty', positions, 'Back and homepage passed.');
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
if (process.argv.includes('--firefox')) firefoxCheck().catch(e => {console.error(e); process.exitCode = 1;});
