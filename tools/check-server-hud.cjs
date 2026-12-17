// Optional Cinder Heart client downloads in the server planner.
// Run with node tools/check-server-hud.cjs [download-site-root].
// MCMODS_WIKI_DIST can point to the wiki 222 dist folder for a second, offline comparison.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const {createHash} = require('node:crypto');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8');
const digest = value => createHash('sha256').update(value).digest('hex');
const base = 'https://mcmods.esmp.app/server-plugins/';
const cinder = 'cinder-tyrant-server-edition';
const cf = 'https://www.curseforge.com/minecraft/';
const hudURL = id => cf + 'bukkit-plugins/' + cinder + '/download/' + id;
const apiURL = id => cf + 'mc-mods/fabric-api/download/' + id;
const all = (root, selector) => [...root.querySelectorAll(selector)];
const visible = (root, selector) => all(root, selector).filter(el => !el.closest('[hidden]'));
const sorted = set => [...set].sort();
const html = read('server-plugins/index.html');
const filter = read('assets/filter.js');
const plan = read('assets/server-plan.js');
const {projects} = JSON.parse(read('catalog.json'));
const extras = JSON.parse(read('tools/extra-files.json'));
const client = projects.find(p => p.slug === cinder).files.filter(f => f.role === 'Optional client HUD');
const files = new Map(client.map(f => [f.id, f]));
const errors = [];

// December 17 public game sections. The two shared JARs need four separate API files.
const fabric = (hud, api) => ({Fabric: [hud, api]});
const expected = new Map(Object.entries({
  '1.20.1': {...fabric(9747631, 5383715), Forge: [9859252]},
  '1.21.1': {...fabric(9861382, 8786256), NeoForge: [9967064]},
  '1.21.3': fabric(10226097, 6601214),
  '1.21.4': fabric(9979170, 6863303),
  '1.21.5': fabric(9979172, 6863346),
  '1.21.6': fabric(9977946, 6720807),
  '1.21.7': fabric(9979632, 6749190),
  '1.21.8': fabric(9979632, 7228829),
  '1.21.9': fabric(9981268, 7343466),
  '1.21.10': fabric(9981268, 7343486),
  '1.21.11': fabric(10227275, 8525513)
}));
const pinned = new Map([
  [10227275, '9797ec5256689817f3625c83f860c7e9a180087a53804edf4734eed5370096e3'],
  [10226097, 'a0e6cd328fa81c22525c5286575109bfc41bf1677ad5077893d2399e3580824b'],
  [9981268, '338e479b25dae788571950ee3a18e45da7dcee4cc935cc9c0ec59d8fe7681d63'],
  [9979632, 'ce327db8a591e262131503ca000e3d28118aa872517285020be45df5d10979fe'],
  [9979172, '8c156f83db4cc4517d3d35ddbc0bc251602ec0dd5b7535b06744cf311d7643e4'],
  [9979170, 'ad4b34003e1b7411a1dc64a293b5da268dbaa8fed66b4e2f766a98a0d33a48cd'],
  [9977946, '561f38e76318d4f6af8bb88cfd904be6e4fdf4770076837dad368764bcebc4dd'],
  [9967064, 'c4525aa1ea135012ec72d3cac109b5c13ba5a464dcdf64a0f39949a95ebd8448'],
  [9861382, '12289a61821f3ec417570b38c800caa5bf91736255c75aec2b454210abd9f845'],
  [9859252, '7230e9e704d87f9df35f603bbd70b063696d8b62b5a2763fcf8f19c3c4a5563c'],
  [9747631, '2b79507c591e1a34ec672d5f8c6c590af60f0ff4f278234049be1a76e4bbcd6c']
]);
const current = new Map();
for (const project of projects.filter(p => p.kind === 'Server plugin')) {
  for (const f of project.files.filter(f => f.channel === 'Release' && f.role === 'Primary')) {
    const pairs = f.testedPlatforms || f.gameVersions.flatMap(g => f.loaders.map(l => [g, l]));
    for (const [game, server] of pairs) {
      const key = game + '~' + server;
      if (!current.has(key)) current.set(key, new Map());
      const row = current.get(key);
      const old = row.get(project.slug);
      if (!old || Date.parse(old.date) < Date.parse(f.date)) row.set(project.slug, f);
    }
  }
}

function evidence() {
  const dist = process.env.MCMODS_WIKI_DIST;
  let wiki;
  if (dist) {
    const text = read(path.resolve(dist, 'mods', cinder, 'index.html')).replace(/\r\n/g, '\n');
    const hash = digest(text);
    assert.equal(hash, 'ce4db1635d8d38a6e478b126146e001de9128ff35a8097b00e85e487e6a8453f', 'Use the wiki 222 release');
    wiki = new JSDOM(text).window;
  }
  const found = new Set();
  for (const [game, choices] of expected) {
    const section = wiki?.document.getElementById('cinder-server-' + game.replaceAll('.', '-'));
    const urls = [];
    for (const [loader, [id, api]] of Object.entries(choices)) {
      const f = files.get(id);
      assert.ok(f && f.gameVersions.includes(game), game + ' ' + loader);
      assert.deepEqual(f.loaders, [loader]);
      assert.deepEqual(f.environments, ['Client']);
      assert.equal(f.channel, 'Release');
      assert.equal(f.downloadUrl, hudURL(id));
      urls.push(hudURL(id));
      const extra = extras.find(e => e.id === id && e.type === 'hud' && e.keys === 'c');
      assert.equal(extra.bytes, f.bytes);
      assert.equal(extra.sha256, pinned.get(id));
      if (f.sha256) assert.equal(f.sha256, extra.sha256);
      assert.equal(f.dependencies.length, api ? 1 : 0);
      if (api) {
        const [dep] = f.dependencies;
        const requirement = dep.filesByGame?.[game] || dep;
        assert.equal(dep.projectId, 306612);
        assert.equal(dep.relation, 'Required dependency');
        assert.equal(requirement.fileId, api);
        assert.equal(requirement.fileUrl.replace('/files/', '/download/'), apiURL(api));
        assert.ok(requirement.fileLabel.endsWith('+' + game));
        urls.push(apiURL(api));
      }
      found.add(id);
    }
    if (wiki) {
      const links = all(section, 'a').map(a => a.href).filter(url => url.includes('/download/') &&
        (url.includes('/fabric-api/') || files.has(Number(url.split('/').pop()))));
      assert.deepEqual(sorted(links), sorted(urls), game + ' wiki');
    }
  }
  assert.deepEqual(found, new Set(pinned.keys()));
  if (wiki) {
    for (const key of current.keys()) {
      const game = key.split('~')[0];
      if (!current.get(key).has(cinder) || expected.has(game)) continue;
      const section = wiki.document.getElementById('cinder-server-' + game.replaceAll('.', '-'));
      assert.ok(section);
      assert.ok(!all(section, 'a').some(a => files.has(Number(a.href.split('/').pop()))));
    }
    wiki.close();
  }
}
function visit(url = base) {
  const virtualConsole = new VirtualConsole().on('jsdomError', e => errors.push(e));
  const {window: w} = new JSDOM(html, {url, runScripts: 'outside-only', virtualConsole});
  const d = w.document;
  const form = d.querySelector('[data-filters]');
  const panel = d.querySelector('[data-server-plan]');
  w.fetch = w.open = () => { throw Error('Unexpected request'); };
  w.eval(filter);
  w.eval(plan);
  function set(key, value) {
    const el = form.elements.namedItem(key);
    el.value = value;
    assert.equal(el.value, value);
    el.dispatchEvent(new w.Event(key === 'q' ? 'input' : 'change', {bubbles: true}));
  }
  const options = key => [...form.elements.namedItem(key).options].map(o => o.value).filter(Boolean);
  function switchTo(loader) {
    const selector = panel.querySelector('select[data-hud-loader]');
    assert.ok(selector);
    const option = [...selector.options].find(o => o.value === loader || o.textContent.trim() === loader);
    assert.ok(option, loader);
    selector.value = option.value;
    selector.dispatchEvent(new w.Event('change', {bubbles: true}));
  }
  return {w, panel, form, set, options, switchTo};
}
const hudTargets = 'details[data-client-hud], a[data-hud-download], a[data-hud-api]';
const downloadIds = txt => [...txt.matchAll(/\/download\/(\d+)\b/g)].map(m => Number(m[1]));
const apiIds = new Set([...expected.values()].map(opt => opt.Fabric[1]));
function noClient(panel, key) {
  assert.deepEqual(visible(panel, hudTargets), [], key);
  const list = panel.querySelector('[data-plan-list]').value;
  assert.ok(!downloadIds(list).some(id => files.has(id) || apiIds.has(id)), key);
}
function inspect(v, game, server, slugs, loader = 'Fabric') {
  const {panel} = v;
  const key = game + '~' + server;
  const wanted = current.get(key);
  const choices = slugs.includes(cinder) && expected.get(game);
  const ids = slugs.map(slug => wanted.get(slug).id);
  const visibleJars = visible(panel, 'a[data-plugin]').map(link => Number(link.href.split('/').pop()));
  assert.deepEqual(sorted(visibleJars), sorted(ids), key);
  const list = panel.querySelector('[data-plan-list]').value;
  const field = panel.querySelector('[data-plan-link]').value;
  if (!slugs.length) {
    assert.equal(field, '');
    assert.equal(list, '');
    noClient(panel, key);
    return;
  }
  const share = new URL(field);
  assert.equal(share.searchParams.get('game'), game);
  assert.equal(share.searchParams.get('loader'), server);
  assert.deepEqual(sorted(share.searchParams.get('plugins').split(',')), sorted(slugs));
  const active = panel.querySelector('a[data-check]');
  assert.deepEqual(sorted(new URL(active.href).searchParams.get('jars').split(',').map(Number)), sorted(ids), key);
  if (!choices) {
    noClient(panel, key);
    assert.ok(!share.searchParams.has('hud'));
    return;
  }
  const [id, api] = choices[loader];
  const [clientBox, ...more] = visible(panel, 'details[data-client-hud]');
  assert.ok(clientBox && !more.length, key + ' should have exactly one optional HUD');
  assert.match(clientBox.textContent, /optional/i);
  assert.match(clientBox.textContent, /mods/i);
  const selectors = visible(clientBox, 'select[data-hud-loader]');
  assert.equal(selectors.length, Number(Object.keys(choices).length > 1), key);
  if (selectors.length) {
    const [select] = selectors;
    const label = o => Object.hasOwn(choices, o.value) ? o.value : o.textContent.trim();
    assert.deepEqual(sorted([...select.options].map(label)), sorted(Object.keys(choices)));
    assert.equal(label(select.selectedOptions[0]), loader);
    assert.ok(select.labels.length || select.getAttribute('aria-label') || select.getAttribute('aria-labelledby'));
  }
  assert.deepEqual(visible(clientBox, 'a[data-hud-download]').map(a => a.href), [hudURL(id)], key);
  assert.deepEqual(visible(clientBox, 'a[data-hud-api]').map(a => a.href), api ? [apiURL(api)] : [], key);
  assert.match(list, /optional/i);
  assert.match(list, /mods/i);
  assert.ok(list.includes(hudURL(id)), key);
  if (api) assert.ok(list.includes(apiURL(api)), key);
  assert.deepEqual(sorted(downloadIds(list).filter(num => files.has(num) || apiIds.has(num))), sorted(choices[loader]), key);
  assert.equal(share.searchParams.get('hud') || 'Fabric', loader);
  assert.ok(list.includes(field), key);
}
async function run() {
  evidence();
  const {serverOptions} = require(path.resolve(root, 'assets/install.js'));
  const manifest = JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
  const {items} = manifest.serverFiles;
  for (const [server,client,fabric,loader] of [[10018358,9859252,9747631,'Forge'],[10018380,9967064,9861382,'NeoForge']]) {
    const route = ids => serverOptions(manifest, ids.map(id => items[id]))[0];
    const choice = ids => new URL(route(ids).path,base).searchParams.get('hud');
    assert.equal(choice([server,client]),loader);
    assert.equal(choice([server,client,client]),loader);
    assert.equal(choice([server,client,fabric]),'choose');
    assert.equal(choice([server,loader==='Forge'?9967064:9859252]),'choose');
    assert.equal(route([server,client]).check,route([server]).check);
    assert.equal(route([client]),undefined);
  }
  const v = visit();
  const entries = [];
  let unsupported = 0, selections = 0, empty = 0, defaults = 0, alternatives = 0;
  noClient(v.panel, 'no filters');
  for (const server of v.options('loader')) {
    v.set('loader', server);
    for (const game of v.options('game')) {
      v.set('game', game);
      const key = game + '~' + server;
      const available = current.get(key);
      if (!available) {
        noClient(v.panel, key);
        unsupported++;
        continue;
      }
      const slugs = [...available.keys()];
      const options = available.has(cinder) && expected.get(game);
      inspect(v, game, server, slugs);
      entries.push([key, options ? Object.keys(options).length : 0]);
      const choose = wanted => {
        for (const box of visible(v.panel, '[data-pick]')) {
          if (box.checked !== wanted.includes(box.value)) box.click();
        }
      };
      for (let mask = 0; mask < 2 ** slugs.length; mask++) {
        const wanted = slugs.filter((_, n) => mask & (1 << n));
        choose(wanted);
        inspect(v, game, server, wanted);
        if (!wanted.length) { empty++; continue; }
        selections++;
        if (!wanted.includes(cinder) || !options) continue;
        defaults++;
        const other = Object.keys(options).find(l => l !== 'Fabric');
        if (!other) continue;
        const serverSetup = () => ['[data-check]', '[data-combine]', '[data-config]'].map(selector => {
          const el = v.panel.querySelector(selector);
          return el.href || el.value;
        });
        const before = serverSetup();
        v.switchTo(other);
        inspect(v, game, server, wanted, other);
        assert.deepEqual(serverSetup(), before, 'HUD choice must not affect server files or artwork');
        alternatives++;
        if (wanted.length === 1) {
          const restored = visit(v.panel.querySelector('[data-plan-link]').value);
          inspect(restored, game, server, wanted, other);
          restored.panel.querySelector('[data-copy-list]').click();
          await Promise.resolve();
          const list = restored.panel.querySelector('[data-plan-list]');
          assert.equal(list.hidden, false);
          assert.equal(list.selectionEnd - list.selectionStart, list.value.length);
          restored.w.close();
        }
        v.switchTo('Fabric');
        inspect(v, game, server, wanted);
      }
    }
  }
  assert.equal(entries.length, current.size);
  assert.equal(entries.length, 48);
  assert.equal(entries.filter(([, count]) => count).length, 29);
  assert.equal(entries.reduce((n, [, count]) => n + count, 0), 35);
  assert.equal(selections, 116);
  assert.equal(empty, 48);
  assert.equal(defaults, 47);
  assert.equal(alternatives, 24);
  v.set('game', '1.21.1');
  v.set('loader', 'Paper');
  const triple = [...current.get('1.21.1~Paper').keys()];
  inspect(v, '1.21.1', 'Paper', triple);
  v.switchTo('NeoForge');
  inspect(v, '1.21.1', 'Paper', triple, 'NeoForge');
  v.set('q', 'Heedless');
  noClient(v.panel, 'history');
  v.set('q', '1.20.1 Forge');
  noClient(v.panel, 'conflicting selection');
  v.form.reset();
  await new Promise(resolve => setTimeout(resolve, 10));
  noClient(v.panel, 'reset');
  v.set('q', 'paper 1.21.10');
  inspect(v, '1.21.10', 'Paper', [cinder]);
  v.set('q', 'paper 1.21.9');
  inspect(v, '1.21.9', 'Paper', [cinder]);
  v.set('q', 'paper 1.21.2');
  noClient(v.panel, 'unpublished game');
  v.w.close();
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({pairs: entries.length, unsupported, selections, empty, hudPairs: 29, clientChoices: 35,
    fabricSelections: defaults, alternativeSelections: alternatives, distinctHUDs: pinned.size, apiFiles: apiIds.size,
    wiki222: Boolean(process.env.MCMODS_WIKI_DIST), restoredAlternatives: 6, errors: errors.length}));
}
run().catch(error => { console.error(error); process.exitCode = 1; });
