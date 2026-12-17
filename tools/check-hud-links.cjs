// Run with node tools/check-hud-links.cjs [download-site-root] [server-plan.js]
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8');
const cinder = 'cinder-tyrant-server-edition';
const base = 'https://mcmods.esmp.app/server-plugins/';
const setup = (game, client) => base + '?game=' + game + '&loader=Paper&plugins=' + cinder + '&hud=' + client + '#setup';
const errors = [];
const virtualConsole = new VirtualConsole().on('jsdomError', e => errors.push(e));
const {window: w} = new JSDOM(read('server-plugins/index.html'), {
  url: setup('1.21.1', 'Forge'), runScripts: 'outside-only', virtualConsole
});
w.fetch = w.open = () => { throw Error('Unexpected request'); };
w.eval(read('assets/filter.js'));
w.eval(read(process.argv[3] || 'assets/server-plan.js'));
const form = w.document.querySelector('[data-filters]');
const panel = w.document.querySelector('[data-server-plan]');
const get = key => panel.querySelector('[data-' + key + ']');
const list = () => get('plan-list').value;
const share = () => new URL(get('plan-link').value);
const visible = key => get(key) && !get(key).closest('[hidden]');
const wait = () => new Promise(resolve => w.setTimeout(resolve, 10));
function set(control, value) {
  control.value = value;
  assert.equal(control.value, value);
  control.dispatchEvent(new w.Event('change', {bubbles: true}));
}
async function restore(url, persisted = false) {
  w.history.pushState(null, '', url);
  w.dispatchEvent(persisted ? new w.PageTransitionEvent('pageshow', {persisted: true}) : new w.PopStateEvent('popstate'));
  await wait();
}
function serverOnly() {
  assert.ok(visible('plugin') && visible('art') && visible('check'));
  assert.ok(list().includes(get('plugin').href) && list().includes(get('art').href));
  assert.ok(!get('hud-download') && !get('hud-api'), 'unexpected client downloads');
  assert.doesNotMatch(list(), /\[ \] HUD #|\/fabric-api\/download\/|undefined/);
  assert.equal(get('copy-list').disabled, false);
  assert.equal(get('copy-plan').disabled, false);
}
function pending(loaders) {
  serverOnly();
  assert.ok(visible('client-hud') && get('client-hud').open);
  assert.match(get('hud-runtime').textContent, /choose.+loader/i);
  const menu = get('hud-loader');
  assert.ok(menu.labels.length && menu.selectedOptions[0].disabled);
  assert.deepEqual([...menu.options].filter(o => !o.disabled).map(o => o.value), loaders);
  assert.equal(share().searchParams.get('hud'), 'choose');
  assert.ok(list().includes(share().href));
  assert.match(list(), /HUD skipped/);
}
function selected(loader, id, api) {
  assert.ok(visible('hud-download'));
  const checkLink = (key, file) => {
    assert.ok(get(key).href.endsWith('/download/' + file));
    assert.ok(list().includes(get(key).href));
  };
  checkLink('hud-download', id);
  if (api) checkLink('hud-api', api);
  else assert.ok(!get('hud-api'));
  assert.doesNotMatch(list(), /HUD skipped/);
  assert.deepEqual(share().searchParams.getAll('hud'), loader === 'Fabric' ? [] : [loader]);
}

async function run() {
  const options = ['Fabric', 'NeoForge'];
  pending(options);
  const saved = share().href;
  const server = () => [get('plugin').href, get('art').href, get('check').href, get('config').value];
  const initial = server();
  get('copy-list').click();
  await wait();
  assert.equal(get('plan-list').hidden, false);
  assert.equal(get('plan-list').selectionEnd, list().length);
  get('pick').click();
  assert.equal(list(), '');
  assert.equal(get('plan-link').value, '');
  get('pick').click();
  pending(options);
  set(get('hud-loader'), 'NeoForge');
  selected('NeoForge', 9967064);
  const valid = share().href;
  assert.deepEqual(server(), initial);
  await restore(saved);
  pending(options);
  await restore(valid, true);
  selected('NeoForge', 9967064);
  set(form.elements.game, '1.20.1');
  pending(['Fabric', 'Forge']);
  set(get('hud-loader'), 'Forge');
  selected('Forge', 9859252);
  set(form.elements.game, '1.21.8');
  pending(['Fabric']);
  set(get('hud-loader'), 'Fabric');
  selected('Fabric', 9979632, 7228829);
  assert.equal(new URL(w.location.href).searchParams.has('hud'), false);
  const invalid = ['', 'Fabric&hud=Fabric', 'NeoForge&hud=Fabric', 'missing', '%20', '%3Cimg%20id%3Dunsafe%3E'];
  for (const value of invalid) {
    await restore(setup('1.21.1', value));
    pending(options);
    assert.ok(!panel.querySelector('#unsafe'));
    assert.equal(share().href, saved);
  }
  set(form.elements.q, 'Heedless');
  assert.equal(list(), '');
  set(form.elements.q, '');
  pending(options);
  set(get('hud-loader'), 'Fabric');
  selected('Fabric', 9861382, 8786256);
  assert.deepEqual(server(), initial);
  await restore(setup('1.21', 'Fabric'));
  serverOnly();
  assert.match(get('plan-rows').textContent, /No Cinder Heart HUD is listed for Minecraft 1\.21\./);
  assert.ok(!share().searchParams.has('hud'));
  await restore(saved);
  form.reset();
  await wait();
  assert.equal(list(), '');
  assert.equal(new URL(w.location.href).searchParams.has('hud'), false);
  set(form.elements.game, '1.21.1');
  set(form.elements.loader, 'Paper');
  selected('Fabric', 9861382, 8786256);
  assert.deepEqual(errors, []);
  console.log('HUD link checks passed for missing, stale and duplicate selections, loader changes, sharing, history and reset.');
}
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => w.close());
