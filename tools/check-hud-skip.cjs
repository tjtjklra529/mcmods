// Optional client files must not be required to share a server-only install plan.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8');
const page = read('server-plugins/index.html');
const {plans} = JSON.parse(page.split('data-server-data>')[1].split('</script>')[0]);
const filter = read('assets/filter.js');
const script = read(process.argv[3] || 'assets/server-plan.js');
const base = 'https://mcmods.esmp.app/server-plugins/';
const cinder = 'cinder-tyrant-server-edition';
const errors = [];
const counts = {setups: 0, loaders: 0, shared: 0, noHud: 0};
function open(url) {
  const virtualConsole = new VirtualConsole().on('jsdomError', e => errors.push(e));
  const {window: w} = new JSDOM(page, {url, runScripts: 'outside-only', virtualConsole});
  w.fetch = w.open = () => { throw Error('Unexpected request'); };
  w.eval(filter);
  w.eval(script);
  const panel = w.document.querySelector('[data-server-plan]');
  const get = name => panel.querySelector('[data-' + name + ']');
  const link = () => new URL(get('plan-link').value);
  const list = () => get('plan-list').value;
  const set = value => {
    const menu = get('hud-loader');
    if (!menu) return;
    menu.value = value;
    menu.dispatchEvent(new w.Event('change', {bubbles: true}));
  };
  const server = () => [get('check').href, get('config').value, get('combine').href,
    ...panel.querySelectorAll('a[data-plugin], a[data-art], a[data-guide]')].map(x => x.href || x);
  function skipped(options) {
    assert.equal(get('hud-toggle').checked, false);
    assert.ok(!get('hud-loader') || (get('hud-loader').disabled && get('hud-loader').closest('[hidden]')));
    assert.equal(link().searchParams.get('hud'), 'none');
    assert.equal(new URL(w.location.href).searchParams.get('hud'), 'none');
    assert.ok(!get('hud-download') && !get('hud-api'));
    assert.ok(!list().includes('Optional Cinder Heart HUD') && list().includes(link().href));
    assert.match(get('hud-runtime').textContent, /without installing/);
    for (const hud of options) {
      assert.ok(!list().includes(hud.url));
      if (hud.api) assert.ok(!list().includes(hud.api.url));
    }
  }
  return {w, get, link, list, set, server, skipped};
}
for (const plan of plans) {
  const options = plan.picks.find(p => p.huds)?.huds;
  const start = new URL(base);
  start.search = new URLSearchParams({game: plan.game, loader: plan.server});
  if (!options) {
    start.searchParams.set('hud', 'none');
    const v = open(start.href);
    assert.ok(!v.get('hud-toggle'));
    assert.equal(v.link().searchParams.get('hud'), null);
    v.w.close();
    counts.noHud++;
    continue;
  }
  const v = open(start.href);
  counts.setups++;
  const baseline = v.server();
  for (const hud of options) {
    v.set(hud.loader);
    assert.equal(v.get('hud-download').href, hud.url);
    const original = v.list();
    assert.ok(original.includes(hud.url) && v.get('hud-toggle').checked);
    const toggle = v.get('hud-toggle');
    assert.ok(toggle.labels.length && toggle.labels[0].textContent.includes('checklist'));
    toggle.click();
    v.skipped(options);
    assert.deepEqual(v.server(), baseline);
    for (const pick of plan.picks) {
      assert.ok(v.list().includes('Server JAR #' + pick.jar));
      assert.ok(v.list().includes('Optional artwork #' + pick.pack));
    }
    const other = open(v.link().href);
    other.skipped(options);
    assert.deepEqual(other.server(), baseline);
    assert.equal(other.list(), v.list());
    other.w.close();
    toggle.click();
    assert.equal(v.get('hud-download').href, hud.url);
    assert.equal(v.list(), original);
    counts.loaders++;
  }
  v.w.close();
  start.searchParams.set('plugins', cinder);
  start.searchParams.set('hud', 'none');
  const one = open(start.href);
  one.skipped(options);
  assert.equal(one.link().searchParams.get('plugins'), cinder);
  assert.equal(one.list().split('Server JAR #').length, 2);
  assert.ok(one.get('config').value);
  one.w.close();
  counts.shared++;
}
for (const query of ['none&hud=Fabric','NeoForge&hud=none','choose']) {
  const v = open(base+'?game=1.21.1&loader=Paper&hud='+query);
  assert.equal(v.link().searchParams.get('hud'), 'choose');
  v.get('hud-toggle').click();
  v.skipped([]);
  v.get('hud-toggle').click();
  assert.equal(v.link().searchParams.get('hud'), 'choose');
  assert.equal(v.get('hud-download'), null);
  v.set('NeoForge');
  assert.ok(v.list().includes('9967064'));
  v.w.close();
}
assert.deepEqual(errors, []);
assert.deepEqual(counts, {setups:29, loaders:35, shared:29, noHud:19});
console.log(JSON.stringify(counts));
