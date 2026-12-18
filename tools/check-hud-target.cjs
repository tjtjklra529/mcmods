// node tools/check-hud-target.cjs [download-site-root] [path/to/install.js]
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
let profiles = 0, setups = 0;
function page(html, url) {
  const virtualConsole = new VirtualConsole().on('jsdomError', e => errors.push(e));
  const {window:w} = new JSDOM(html, {url: new URL(url, origin).href, runScripts:'outside-only', virtualConsole});
  w.fetch = w.open = () => { throw Error('Unexpected request'); };
  return w;
}

function checklist(path, preference, hud, api) {
  const w = page(setup, path);
  try {
    w.eval(read('assets/filter.js'));
    w.eval(read('assets/server-plan.js'));
    const get = key => w.document.querySelector('[data-' + key + ']');
    const list = get('plan-list').value;
    assert.ok(list.includes('[ ] Server JAR #') && list.includes('[ ] Optional artwork #'));
    // Releases without any HUD have no client choice to serialize.
    if (new URL(path, origin).searchParams.get('game') === '1.21') assert.ok(!get('hud-toggle'));
    assert.equal(new URL(get('plan-link').value).searchParams.get('hud'), get('hud-toggle') ? preference : null);
    assert.equal(get('hud-download')?.href.split('/').pop(), hud?.toString());
    assert.equal(get('hud-api')?.href.split('/').pop(), api?.toString());
    if (hud) assert.ok(list.includes('[ ] HUD #' + hud));
    else assert.doesNotMatch(list, /\[ \] HUD #|fabric-api\/download/);
    if (api) assert.ok(list.includes('/fabric-api/download/' + api));
    else assert.doesNotMatch(list, /fabric-api\/download/);
    if (preference === 'choose') assert.equal(get('hud-loader').value, 'choose');
    if (preference === 'none' && get('hud-toggle')) assert.equal(get('hud-toggle').checked, false);
    setups++;
  } finally { w.close(); }
}

async function profile(game, loader, ids, preference, hud, api) {
  const w = page(install, '/install/#profile');
  try {
    Object.assign(w, {File, Blob, TextDecoder, DecompressionStream});
    w.eval(read('assets/profile-archive.js'));
    w.eval(read(script));
    const text = JSON.stringify({manifestVersion:1, manifestType:'minecraftModpack',
      minecraft:{version:game, modLoaders:[{primary:true, id:loader}]},
      files:ids.map(id => ({fileID:Math.abs(id), projectID:items[Math.abs(id)].project, required:id > 0}))});
    const input = w.document.getElementById('profile-file');
    Object.defineProperty(input, 'files', {value:[new File([text], 'manifest.json')]});
    input.dispatchEvent(new w.Event('change', {bubbles:true}));
    const find = () => w.document.querySelector('#profile-review .server-matches');
    for (let n = 0; n < 100 && !find(); n++) await new Promise(resolve => setTimeout(resolve, 5));
    const links = find();
    assert.ok(links, 'No server routes for ' + text);
    const select = links.querySelector('select');
    const [download, wiki] = links.querySelectorAll('a');
    const plain = serverOptions(data, [items[ids[0]]]);
    const preferred = plain.find(r => r.game === game) || plain[0];
    assert.equal(wiki.href, preferred.check, 'Default route must prefer the profile patch');
    assert.equal(select.options.length, plain.length);
    for (const option of select.options) {
      select.value = option.value;
      select.dispatchEvent(new w.Event('change', {bubbles:true}));
      const url = new URL(download.href);
      const exact = url.searchParams.get('game') === game;
      const expected = exact ? preference : ids.length > 1 ? 'choose' : 'none';
      assert.equal(url.searchParams.get('hud'), expected, text + ' → ' + download.href);
      url.searchParams.delete('hud');
      assert.ok(plain.some(r => r.check === wiki.href && origin + r.path === url.href), 'Changed server files');
      checklist(download.href, expected, exact ? hud : undefined, exact ? api : undefined);
    }
    profiles++;
  } finally { w.close(); }
}

async function run() {
  const neo = 'neoforge-21.1.267', fabric = 'fabric-0.16.14';
  await profile('1.21.1', neo, [10018380], 'NeoForge', 9967064);
  await profile('1.21.1', neo, [10018380, 9967064, -9861382], 'NeoForge', 9967064);
  await profile('1.21.1', neo, [10018380, 9861382], 'choose');
  await profile('1.21.1', neo, [10018380, 9967064, 9861382], 'choose');
  await profile('1.21.1', fabric, [10018380, 9967064], 'choose');
  await profile('1.21.1', fabric, [10018380], null, 9861382, 8786256);
  await profile('1.20.1', 'forge-47.4.28', [10018358], 'Forge', 9859252);
  await profile('1.21.1', 'neoforge-21.1.1', [10018380], 'none');
  await profile('1.21.1', 'neoforge-21.2.0', [10018380], 'none');
  await profile('1.21.1', 'quilt-0.27.1', [10018380], 'none');
  await profile('1.21.1', 'unlisted-1.0', [10018380], 'none');
  await profile('1.21.4', 'neoforge-21.4.1', [10227122], 'none');
  await profile('1.21', fabric, [10023255], 'none');
  await profile('1.20.1', fabric, [10018380], 'none');
  await profile('1.21.7', fabric, [10227148], null, 9979632, 6749190);
  await profile('1.21.8', fabric, [10227148, 9979632], null, 9979632, 7228829);
  checklist(serverOptions(data, [items[10018380]])[0].path, null, 9861382, 8786256);
  checklist(serverOptions(data, [items[10018380], items[9967064]])[0].path, 'NeoForge', 9967064);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({profiles, setups}));
}
run().catch(error => { console.error(error); process.exitCode = 1; });
