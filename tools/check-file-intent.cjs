// Compare search results to the published files without fetching a download.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const read = k => fs.readFileSync(path.resolve(__dirname, '..', k), 'utf8');
const {projects} = JSON.parse(read('catalog.json'));
const catalog = new Map(projects.flatMap(p => p.files.map(f => [f.id, f])));
const files = [...catalog.values()];
const source = files.filter(f => f.role === 'Source');
const client = files.filter(f => f.role === 'Optional client HUD');
const ids = a => a.map(f => f.id).sort((a,b) => a-b);
const check = {sources:source.length,hud:client.length,searches:0,links:0,platforms:0};
function open(route = '', search = '') {
  const {window:w} = new JSDOM(read(route+'index.html'), {
    url:'https://mcmods.esmp.app/'+route+search, runScripts:'outside-only'
  });
  w.eval(read('assets/filter.js'));
  const d = w.document;
  const form = d.querySelector('[data-filters]');
  const rows = selector => [...d.querySelectorAll(selector)].filter(r => !r.closest('[hidden]'));
  function find(q, expected, filters = {}) {
    if (q !== null) {
      for (const field of form.querySelectorAll('[name]')) {
        const value = field.name === 'q' ? q : filters[field.name] || '';
        field.value = value;
        assert.equal(field.value, value);
      }
      form.dispatchEvent(new w.Event('input', {bubbles:true}));
    }
    const matches = rows('[data-file-match], [data-record], [data-pack-match]');
    if (!route && q !== null && matches.length) {
      // The first click on a result must survive the field's change on blur.
      form.elements.q.dispatchEvent(new w.Event('change',{bubbles:true}));
      assert(matches.every(r => r.isConnected), 'Replaced a result during blur for '+q);
    }
    const actual = matches.map(row => {
      const id = Number(row.dataset.fileMatch || row.id.replace('file-', ''));
      const file = catalog.get(id);
      assert(file, 'Unexpected card for ' + q);
      assert.equal(row.querySelector('a.button').href, file.downloadUrl);
      if (!route) assert(row.querySelector('a:not(.button)').hash === '#file-'+id);
      check.links++;
      return id;
    });
    assert.deepEqual(actual.sort((a,b)=>a-b), [...expected].sort((a,b)=>a-b), q);
    assert.equal(d.querySelector('[data-empty]').hidden, !!actual.length, q);
    check.searches++;
    return w.location.search;
  }
  return {find, close:()=>w.close(), rows};
}
const home = open();
for (const q of ['source','source code','sources']) home.find(q,ids(source));
home.find('source zip',ids(source.filter(f => f.filename.endsWith('.zip'))));
home.find('source jar',[8918329]);
for (const q of ['HUD', 'Cinder Heart HUD', 'optional client HUD']) home.find(q,ids(client));
const byPlatform = new Map();
for (const file of source.concat(client)) {
  const release = file.loaders.length ? file : catalog.get(file.parentId);
  const pairs = release.testedPlatforms || release.gameVersions.flatMap(g => release.loaders.map(l => [g,l]));
  for (const [game, loader] of pairs) {
    const key = [file.role === 'Source' ? 'source' : 'HUD', loader, 'Minecraft', game].join(' ');
    if (!byPlatform.has(key)) byPlatform.set(key, new Set());
    byPlatform.get(key).add(file.id);
  }
}
for (const [q, expected] of byPlatform) {
  home.find(q,expected);
  check.platforms++;
}
const hud = 'Cinder heart HUD Fabric 1.21.1';
const saved = home.find(hud,[9861382],{kind:'Mod'});
const shared = open('', saved);
shared.find(null,[9861382]);
shared.close();
home.find(hud,[9861382],{kind:'Server plugin'});
home.find(hud,[],{kind:'Resource pack'});
home.find(hud,[],{loader:'NeoForge'});
home.find('HUD Paper',[]);
home.find('Cinder Heart HUD source Fabric 1.21.1',[9861390]);
home.find('Cinder Tyrant 1.2.2',[10255074,9862301,9857766,9857763,9857370,9857328]);
home.find('Cinder Tyrant 1.2.1 Minecraft 1.21.1 Fabric',[9964750]);
home.find('Carry & Quarry 0.3.63',[9982079,9982076]);
home.find('Carry & Quarry 0.3.63 sources',[9982102,9982085]);
home.find('Carry & Quarry 0.3.63 Quilt',[]);
for (const q of ['Cinder Tyrant Minecraft 1.2.2','Cinder MC1.2.2','Ornithe Fabric 1.2.2']) {
  home.find('HUD Paper',[]);
  const form = home.rows('[data-filters]')[0];
  form.elements.q.value = q;
  form.dispatchEvent(new form.ownerDocument.defaultView.Event('input', {bubbles:true}));
  assert.deepEqual(home.rows('[data-card-download]').map(a=>a.href.split('/').pop()),['9578502'],q);
  assert.equal(home.rows('[data-file-match]').length,0);
}
home.close();
const server = open('projects/cinder-tyrant-server-edition/');
server.find(hud, [9861382]);
server.find(hud+' source', [9861390]);
server.find('source',ids(projects.find(p=>p.slug==='cinder-tyrant-server-edition').files.filter(f=>f.role==='Source')));
server.find('Cinder resource pack Paper 1.21.1',[9747796]);
server.close();
const boss = open('projects/cinder-tyrant/');
boss.find('Cinder Tyrant 1.2.2',[10255074,9862301,9857766,9857763,9857370,9857328]);
boss.find('Cinder Tyrant Fabric 1.2.1 Minecraft 1.21.1',[9964750]);
boss.find('Cinder Tyrant Minecraft 1.2.2',[9578502]);
boss.close();
console.log(JSON.stringify(check));
