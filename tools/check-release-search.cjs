// Offline DOM regression checks. Optional argument points at a staged filter.js.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = path.resolve(process.env.MCMODS_HOME_SNAPSHOT || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8');
const script = read(process.argv[2] || 'assets/filter.js');
const {projects} = JSON.parse(read('catalog.json'));
const files = new Map(projects.flatMap(p => p.files.map(f => [f.id, f])));
const stats = {searches:0, downloads:0, shared:0};
const sort = a => [...a].sort((a,b) => a - b);
const cinder = projects.find(p => p.slug === 'cinder-tyrant');
const release121 = cinder.files.filter(f => f.name.startsWith('Cinder Tyrant 1.2.1 '));
const primary = release121.filter(f => f.role === 'Primary').map(f => f.id);
assert.equal(primary.length, 17);
assert.equal(files.get(9578508).name.includes('1.1.0'), true);
assert.deepEqual(files.get(9578508).gameVersions, ['1.2.1']);

function open(slug = '', search = '') {
  const route = slug ? 'projects/'+slug+'/' : '';
  const {window:w} = new JSDOM(read(route+'index.html'), {
    url:'https://mcmods.esmp.app/'+route+search, runScripts:'outside-only'
  });
  const d = w.document;
  w.eval(script);
  const form = d.querySelector('[data-filters]');
  function check(q, ids, filters = {}) {
    if (q !== null) {
      for (const control of form.querySelectorAll('[name]')) {
        const value = control.name === 'q' ? q : filters[control.name] || '';
        control.value = value;
        assert.equal(control.value,value);
      }
      form.dispatchEvent(new w.Event('input',{bubbles:true}));
    } else stats.shared++;
    const visible = selector => [...d.querySelectorAll(selector)].filter(n => !n.closest('[hidden]'));
    const rows = visible('[data-file-match], [data-record], [data-pack-match]');
    const actual = rows.flatMap(row => {
      const file = Number(row.dataset.fileMatch || row.dataset.id || row.id.replace('file-', ''));
      const actions = file ? [row.querySelector('a.button[href*="/download/"]')] :
        [...row.querySelectorAll('[data-card-download],[data-core-download]')].filter(a => !a.closest('[hidden]'));
      assert(actions.length, 'Unexpected card for '+q);
      return actions.map(a => {
        const id = file || Number(a.pathname.split('/').pop());
        assert.equal(a.href,files.get(id).downloadUrl,q);
        if (row.dataset.fileMatch) assert.equal(row.querySelector('a:not(.button)').hash,'#file-'+id);
        stats.downloads++;
        return id;
      });
    });
    assert.deepEqual(sort(actual),sort(ids),w.location.href);
    assert.equal(d.querySelector('[data-empty]').hidden,!!ids.length,q);
    stats.searches++;
    return w.location.search;
  }
  return {check, close:()=>w.close()};
}
const home = open();
for (const q of ['Cinder Tyrant v1.2.1','Boss 1.2.1','Cinder Tyrant boss V1.2.1','boss Fabric (v1.2.1)']) {
  home.check(q,primary);
}
const shared = home.check('Cinder Tyrant 1.21.8 fabric v1.2.1',[10231014]);
const reopened = open('',shared);
reopened.check(null,[10231014]);
reopened.close();
for (const [q,ids] of [
  ['Cinder boss v1.2.1 1.21.8 source',[10239924]],
  ['Cinder Tyrant: Server Edition Paper v0.0.5 1.21.8',[10227148]],
  ['boss Paper v0.0.5 1.21.8 source',[10227150]],
  ['Cinder Minecraft v1.2.1',[9578508]],
  ['Ornithe Fabric 1.2.1 boss',[9578508]],
  ['Cinder v1.2.1 Ornithe Fabric',[]],
  ['boss v1.2.1 Minecraft 1.2.1',[]],
  ['Cinder v1.2.1 v1.2.2',[]],
  ['Cinder v1.2.10',[]],
  ['Carry & Quarry v0.3.63',[9982079,9982076]],
  ['Carry & Quarry boss v0.3.63',[]],
  ['IDEAS Workshop v0.0.1.4.8-port.1.21.5',[10018497]],
  ['IDEAS Workshop v0.0.1.4.8-port.1.21.5 source',[10018638]],
  ['IDEAS Workshop v0.0.1.4.8-port.1.21.5 Minecraft 1.21.5',[]],
  ['Praseodymium v0.2.0-beta.1-port.1.19.2',[9156957]],
  ['Praseodymium v0.2.0-beta.1 1.21.4',[9129004]],
  ['Praseodymium v0.2.0-beta.1 1.21.5',[]],
  ['Grand Workshop Core Edition v0.9.0-dev.8 1.21.1 Fabric',[9127300,9061425]],
  ['Grand Workshop Core Edition Fabric 1.21.1',[9854564]],
  ['Grand Workshop Complete Edition v0.9.3 1.21.1 Fabric',[10268495]],
  ['Grand Workshop Complete Edition v0.9.3 1.21.1 Fabric sources',[10268579]],
  ['#10231014',[10231014]],
  [files.get(10231014).filename,[10231014]]
]) home.check(q,ids);
home.check('Cinder v1.2.1 1.21.8 Fabric',[],{loader:'Forge'});
home.close();

const mod = open('cinder-tyrant');
mod.check('boss 1.2.1',primary);
mod.check('Cinder Tyrant v1.2.1',release121.map(f => f.id));
mod.check('boss v1.2.1 Minecraft 1.21.8',[10231014]);
mod.check('boss v1.2.1 Minecraft 1.21.8 source',[10239924]);
mod.check('Minecraft v1.2.1',[9578508]);
mod.check('v1.2.1',[],{game:'1.2.1'});
mod.close();
const server = open('cinder-tyrant-server-edition');
server.check('boss v0.0.5 Paper 1.21.8',[10227148]);
server.check('boss v0.0.5 Spigot 1.21.8',[]);
server.check('Cinder Tyrant: Server Edition v0.0.5 Paper 1.21.8',[10227148,10227150]);
server.close();
const workshop = open('grand-workshop');
workshop.check('Complete Edition v0.9.3 Fabric 1.21.1',[10268495,10268579]);
workshop.check('Core Edition v0.9.1 Fabric 1.21.1',[9854564]);
workshop.check('Core Edition v0.9.1 Fabric 1.21.1',[],{edition:'Complete'});
workshop.close();
console.log(JSON.stringify(stats));
