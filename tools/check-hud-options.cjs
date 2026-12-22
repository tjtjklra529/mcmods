// Run node tools/check-hud-options.cjs after building the download directory.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const project = JSON.parse(read('catalog.json')).projects.find(p => p.id === 1823067);
const plugins = project.files.filter(f => f.role === 'Primary');
const records = new Map(project.files.map(f => [f.id, f]));
const download = id => records.get(id).downloadUrl;
const urls = role => new Set(project.files.filter(f => f.role === role).map(f => f.downloadUrl));
const huds = urls('Optional client HUD'), packs = urls('Resource pack');
const api = 'https://www.curseforge.com/minecraft/mc-mods/fabric-api/download/';
const cases = {
  // Minecraft version -> artwork ZIP, Fabric API, then recommended HUDs in loader order.
  '1.20.1': [9747630, 5383715, 9747631, 9859252],
  '1.20.2': [9747790], '1.20.3': [9747793], '1.20.4': [9747793], '1.20.6': [9747794],
  '1.21': [9747796],
  '1.21.1': [9747796, 8786256, 9861382, 9967064],
  '1.21.3': [10226102, 6601214, 10226097],
  '1.21.4': [9972967, 6863303, 9979170],
  '1.21.5': [9974890, 6863346, 9979172],
  '1.21.6': [9977326, 6720807, 9977946],
  '1.21.7': [9979366, 6749190, 9979632],
  '1.21.8': [9979366, 7228829, 9979632],
  '1.21.9': [9980410, 7343466, 9981268],
  '1.21.10': [9980410, 7343486, 9981268],
  '1.21.11': [10226865, 8525513, 10227275]
};
assert.equal(plugins.length, 45);
assert.equal(huds.size, 13);
const links = row => [...row.querySelectorAll('a[href]')];
const visible = row => links(row).filter(el => !el.closest('[hidden]')).map(el => el.href);
for (const route of ['/projects/cinder-tyrant-server-edition/', '/server-plugins/']) {
  const page = new JSDOM(read(route + 'index.html'), {url: 'https://mcmods.esmp.app' + route, runScripts: 'outside-only'});
  const w = page.window, doc = w.document;
  const row = f => doc.getElementById('file-' + f.id);
  let eligible = 0, direct = 0, replacement = 0, filtered = 0;
  assert.equal(doc.querySelectorAll('.ct-hud').length, 45);
  for (const f of plugins) {
    const [pack, , ...ids] = cases[f.gameVersions[0]];
    const prompt = row(f).querySelector('.ct-hud');
    const hrefs = links(row(f)).map(a => a.href);
    const apiUrls = f.gameVersions.map(g => cases[g][1]).filter(Boolean).map(id => api + id);
    assert.deepEqual(hrefs.filter(h => packs.has(h)), [download(pack)], 'artwork ' + f.id);
    assert.deepEqual(hrefs.filter(h => huds.has(h)), ids.map(download), 'HUDs ' + f.id);
    assert.deepEqual(hrefs.filter(h => h.startsWith(api)).sort(), apiUrls.sort(), 'API ' + f.id);
    assert.equal(row(f).querySelector('a.button').href, f.downloadUrl);
    assert(row(f).querySelector('.ct-pair a').href.endsWith('?ctFile=' + f.id + '#check-your-pack'));
    assert(prompt && !prompt.closest('details'));
    if (!ids.length) {
      assert.match(prompt.textContent, /No matching Heart HUD.+without it/);
      assert.equal(links(prompt).length, 0);
      continue;
    }
    eligible++;
    direct += ids.length;
    assert.match(prompt.textContent, /Optional Heart HUD.+only one HUD.+client.+mods\//);
    assert.match(prompt.textContent, /Fabric API/);
    if (ids.length > 1) assert.match(prompt.textContent, /Fabric HUD with Fabric API or (Neo)?Forge HUD/);
    for (const id of ids) {
      const file = records.get(id);
      const a = links(prompt).find(a => a.href === file.downloadUrl);
      assert(a && a.textContent.startsWith(file.loaders[0] + ' HUD'));
      if ([9979170, 9979172].includes(id)) {
        replacement++;
        assert.match(a.textContent, /0\.0\.2/);
        assert.match(prompt.textContent, /Remove HUD 0\.0\.1 first/);
      }
    }
    if (f.optionalHudFileId) {
      assert(hrefs.some(h => h.endsWith('/#file-' + f.optionalHudFileId)));
      assert(hrefs.includes('https://wiki.mcmods.esmp.app' + records.get(f.optionalHudFileId).hudGuide));
    }
  }
  assert.deepEqual([eligible, direct, replacement], [27, 37, 6]);
  w.eval(read('assets/filter.js'));
  const form = doc.querySelector('[data-filters]');
  for (const game of Object.keys(cases)) {
    form.elements.namedItem('game').value = game;
    form.dispatchEvent(new w.Event('input', {bubbles: true}));
    for (const f of plugins.filter(f => f.gameVersions.includes(game))) {
      const [pack, pin, ...ids] = cases[game];
      const shown = visible(row(f));
      assert.deepEqual(shown.filter(h => packs.has(h)), [download(pack)], 'visible art ' + f.id);
      assert.deepEqual(shown.filter(h => huds.has(h)), ids.map(download), 'visible HUDs ' + f.id);
      assert.deepEqual(shown.filter(h => h.startsWith(api)), pin ? [api + pin] : [], 'visible API ' + f.id);
      filtered++;
    }
  }
  assert.equal(filtered, 51);
  w.close();
  console.log(route, '45 plugin rows, 27 eligible, 37 HUD links, 18 without HUD, 51 version filters passed');
}
