// Run with node tools/check-server-hud-transfer.cjs [download-site-root] [path/to/install.js]
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8');
const script = process.argv[3] ? path.resolve(process.argv[3]) : path.join(root, 'assets/install.js');
const {serverOptions} = require(script);
const install = read('install/index.html'), setup = read('server-plugins/index.html');
const data = JSON.parse(install.split('id="plan-data">')[1].split('</script>')[0]);
const {items} = data.serverFiles;
const origin = 'https://mcmods.esmp.app';
const errors = [];
const counts = {routes: 0, setups: 0, prompts: 0};
function page(html, url) {
  const virtualConsole = new VirtualConsole().on('jsdomError', e => errors.push(e));
  const {window: w} = new JSDOM(html, {url: new URL(url, origin).href, runScripts: 'outside-only', virtualConsole});
  w.fetch = w.open = () => { throw Error('Unexpected request'); };
  return w;
}

// The checker lists matching server files. A conflicting HUD cannot invalidate
// those matches or change the JARs and ZIPs sent to the wiki.
function route(game, plugin, clients, expected) {
  const base = serverOptions(data, [items[plugin]]);
  const routes = serverOptions(data, [items[plugin], ...clients.map(id => items[id])]);
  assert.deepEqual(routes.map(r => r.check), base.map(r => r.check));
  const match = routes.find(r => r.game === game && r.loader === 'Paper');
  const url = new URL(match.path, origin);
  assert.deepEqual(url.searchParams.getAll('hud'), expected ? [expected] : [], [game, plugin, ...clients].join(' '));
  url.searchParams.delete('hud');
  assert.equal(url.pathname + url.search + url.hash, base.find(r => r.check === match.check).path);
  counts.routes++;
  return match;
}

// Exercise the visible export checker too. Optional entries don't count unless bundled.
async function exportLink(optional, expected, version) {
  const w = page(install, '/install/#profile');
  try {
    Object.assign(w, {File, Blob, TextDecoder, DecompressionStream});
    w.eval(read('assets/profile-archive.js'));
    w.eval(read(script));
    const text = JSON.stringify({manifestVersion: 1, manifestType: 'minecraftModpack',
      minecraft: {version: '1.21.1', modLoaders: [{primary: true, id: 'neoforge-' + version}]},
      files: [10018380, 9967064, 9861382].map(fileID => ({
        fileID, projectID: 1823067, required: fileID !== 9861382 || !optional
      }))});
    const input = w.document.getElementById('profile-file');
    Object.defineProperty(input, 'files', {value: [new File([text], 'manifest.json')]});
    input.dispatchEvent(new w.Event('change', {bubbles: true}));
    const find = () => w.document.querySelector('.server-matches');
    for (let n = 0; n < 100 && !find(); n++) await new Promise(resolve => setTimeout(resolve, 5));
    const links = find();
    assert.ok(links, 'No server links for recognized profile');
    const select = links.querySelector('select');
    select.value = expected.path;
    assert.equal(select.value, expected.path, 'Expected a server route for NeoForge ' + version);
    select.dispatchEvent(new w.Event('change', {bubbles: true}));
    assert.deepEqual([...links.querySelectorAll('a')].map(a => a.href), [origin + expected.path, expected.check]);
  } finally { w.close(); }
}

function verify(match, plugin, loader, id, api) {
  const w = page(setup, match.path);
  try {
    w.eval(read('assets/filter.js'));
    w.eval(read('assets/server-plan.js'));
    const panel = w.document.querySelector('[data-server-plan]');
    const get = key => panel.querySelector('[data-' + key + ']');
    const list = () => get('plan-list').value;
    const shared = () => new URL(get('plan-link').value);
    const file = (key, number) => {
      assert.ok(get(key).href.endsWith('/download/' + number));
      assert.ok(list().includes(get(key).href));
    };
    file('plugin', plugin);
    file('art', new URL(match.check).searchParams.get('art'));
    assert.equal(get('check').href, match.check);
    counts.setups++;
    if (new URL(match.path, origin).searchParams.get('hud') === 'choose') {
      assert.ok(!get('hud-download') && !get('hud-api'));
      assert.doesNotMatch(list(), /\[ \] HUD #|\/fabric-api\/download\/|undefined/);
      if (!loader) {
        assert.ok(!get('client-hud'));
        assert.ok(panel.textContent.includes('No Cinder Heart HUD is listed for Minecraft ' + match.game + '.'));
        return;
      }
      assert.equal(shared().searchParams.get('hud'), 'choose');
      assert.ok(list().includes(shared().href));
      assert.match(list(), /HUD skipped/);
      const menu = get('hud-loader');
      assert.ok(get('client-hud').open && menu.selectedOptions[0].disabled);
      menu.value = loader;
      menu.dispatchEvent(new w.Event('change', {bubbles: true}));
      counts.prompts++;
    }
    file('hud-download', id);
    if (api) file('hud-api', api);
    else assert.ok(!get('hud-api') && !list().includes('/fabric-api/download/'));
    assert.doesNotMatch(list(), /HUD skipped/);
    assert.deepEqual(shared().searchParams.getAll('hud'), loader === 'Fabric' ? [] : [loader]);
    assert.ok(list().includes(shared().href));
    assert.equal(get('check').href, match.check);
  } finally { w.close(); }
}

async function run() {
  const mixed = route('1.21.1', 10018380, [9967064, 9861382], 'choose');
  assert.deepEqual(route('1.21.1', 10018380, [9861382, 9967064], 'choose'), mixed);
  const neo = route('1.21.1', 10018380, [9967064], 'NeoForge');
  assert.deepEqual(route('1.21.1', 10018380, [9967064, 9967064], 'NeoForge'), neo);
  await exportLink(false, mixed, '21.1.267');
  await exportLink(true, neo, '21.1.267');
  await exportLink(true, mixed, '21.1.1');
  await exportLink(true, mixed, '21.2.0');
  verify(mixed, 10018380, 'NeoForge', 9967064);
  verify(neo, 10018380, 'NeoForge', 9967064);
  verify(route('1.20.1', 10018358, [9859252], 'Forge'), 10018358, 'Forge', 9859252);
  for (const ids of [[], [9861382]]) {
    verify(route('1.21.1', 10018380, ids), 10018380, 'Fabric', 9861382, 8786256);
  }
  for (const ids of [[9859252], [9747631], [9967064, 9747631], [9861382, 9747631]]) {
    verify(route('1.21.1', 10018380, ids, 'choose'), 10018380, 'Fabric', 9861382, 8786256);
  }
  verify(route('1.20.1', 10018358, [9967064], 'choose'), 10018358, 'Forge', 9859252);
  verify(route('1.21.4', 10227122, [9973847], 'choose'), 10227122, 'Fabric', 9979170, 6863303);
  verify(route('1.21', 10023255, [9861382], 'choose'), 10023255);
  // One shared client JAR needs different APIs on these two game versions.
  verify(route('1.21.7', 10227148, [9979632]), 10227148, 'Fabric', 9979632, 6749190);
  verify(route('1.21.8', 10227148, [9979632]), 10227148, 'Fabric', 9979632, 7228829);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify(counts));
}
run().catch(error => { console.error(error); process.exitCode = 1; });
