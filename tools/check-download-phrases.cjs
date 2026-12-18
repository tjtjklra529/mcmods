// Run with Node and local jsdom. Optional argument points at a staged filter.js.
// Only static pages and their own catalog are used. No file is downloaded.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = path.resolve(process.env.MCMODS_HOME_SNAPSHOT || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8');
const code = read(process.argv[2] || 'assets/filter.js');
const {projects} = JSON.parse(read('catalog.json'));
const files = new Map(projects.flatMap(p => p.files.map(f => [f.id, f])));
const stats = {projects:0, searches:0, phrases:0, downloadLinks:0, shared:0};

function open(slug = '', search = '') {
  const route = slug ? 'projects/' + slug + '/' : '';
  const {window:w} = new JSDOM(read(route+'index.html'), {
    url:'https://mcmods.esmp.app/'+route+search, runScripts:'outside-only'
  });
  const d = w.document;
  const errors = [];
  w.addEventListener('error', event => errors.push(event.message));
  w.eval(code);
  const form = d.querySelector('[data-filters]');
  function find(q, filters = {}) {
    if (q !== null) {
      for (const field of form.querySelectorAll('[name]')) {
        const value = field.name === 'q' ? q : filters[field.name] || '';
        field.value = value;
        assert.equal(field.value, value);
      }
      form.dispatchEvent(new w.Event('input', {bubbles:true}));
      if (q) assert.equal(new URL(w.location.href).searchParams.get('q'), q);
    } else stats.shared++;
    assert.deepEqual(errors, [], w.location.href);
    stats.searches++;
    const visible = selector => [...d.querySelectorAll(selector)].filter(n=>!n.closest('[hidden]'));
    const ids = visible('a.button[href*="/download/"]').map(link => {
      const id = Number(link.pathname.split('/').pop());
      assert.equal(link.href, files.get(id).downloadUrl, w.location.href);
      stats.downloadLinks++;
      return id;
    });
    if (ids.length) assert(d.querySelector('[data-empty]').hidden);
    return ids;
  }
  function check(q, ids, filters) {
    assert.deepEqual(find(q, filters), ids, w.location.href);
    if (!ids.length) assert.equal(d.querySelector('[data-empty]').hidden, false, w.location.href);
  }
  return {find, check, saved:()=>w.location.search, close:()=>w.close()};
}

const home = open();
for (const project of projects) {
  const file = project.files.find(f => f.role === 'Primary');
  const [game, loader] = file.testedPlatforms?.[0] || [file.gameVersions[0],file.loaders[0]];
  const label = project.name;
  const pair = [loader,game].filter(Boolean).join(' ');
  const page = open(project.slug);
  for (const view of [home,page]) {
    const expected = view.find(label+' '+pair);
    assert(expected.includes(file.id), label+' '+pair);
    for (const q of [
      'Download '+label+' '+pair,
      label+' '+pair+' DOWNLOAD',
      label+' for '+pair,
      label+' downloads on '+pair,
      'Download '+label+' for Minecraft '+game+(loader ? ' '+loader : ''),
    ]) {
      view.check(q,expected);
      stats.phrases++;
    }
  }
  stats.projects++;
  page.close();
}
assert.equal(stats.projects,18);
assert.equal(stats.phrases,180);
home.check('Praseodymium for Fabric 1.21.5',[9976106]);
home.check('Download Grand Workshop Complete for Fabric 1.21.1',[10268495]);
home.check('Grand Workshop Core Edition downloads on Fabric 1.21.1',[9854564]);
home.check('Download boss v0.0.5 for Paper 1.21.8',[10227148]);
home.check('Download boss v0.0.1 for Forge 1.20.1',[9854596]);
home.check('boss v0.0.1 on Neo Forge 1.21.1 download',[9854959]);
home.check('Download boss v1.2.1 for Minecraft 1.21.8 Fabric',[10231014]);
const shared = open('',home.saved());
shared.check(null,[10231014]);
shared.close();

const mod = open('cinder-tyrant');
for (const view of [home, mod]) {
  view.check('Download boss for Legacy Fabric 1.12.2',[9578262]);
  view.check('Download boss for Fabric 1.12.2',[]);
  view.check('boss for Minecraft 1.2.1 download',[9578508]);
  view.check('boss downloads for Ornithe Fabric 1.2.1',[9578508]);
  view.check('Download boss 1.2.1 source on Fabric 1.21.8',[10239924]);
  view.check('Download boss v1.2.1 for Minecraft 1.2.1',[]);
  view.check('Download boss for Fabric 1.21.8',[],{loader:'Forge'});
  view.check('Download boss v1.2.1 for Fabric 1.21.8',[],{game:'1.21.7'});
  view.check('Download boss v1.2.1 v1.2.2 Fabric 1.21.8',[]);
  view.check('Download boss for Fabric 1.21.8 Forge',[]);
  view.check('downloadable boss for Fabric 1.21.8',[]);
  const f = files.get(10231014);
  for (const key of [String(f.id),'#'+f.id,f.filename,f.pageUrl,f.downloadUrl+'?via=share#files']) {
    view.check('Download '+key,[f.id]);
    view.check(key+' download',[],{game:'1.21.7'});
  }
  view.check('Download '+f.downloadUrl.replace('/cinder-tyrant/','/praseodymium/'),[]);
}
mod.close();
const server = open('cinder-tyrant-server-edition');
for (const view of [home,server]) {
  // The only matching client mod for this release is the optional HUD.
  view.check('boss v0.0.1 Fabric 1.21.8',[]);
  view.check('Download boss v0.0.1 source for Fabric 1.21.8',[]);
  view.check('Download boss HUD v0.0.1 for Fabric 1.21.8',[9979632]);
  view.check('boss HUD source on Fabric 1.21.8 download',[9979633]);
  view.check('Download #9979632',[9979632]);
}
server.close();
const workshop = open('grand-workshop');
workshop.check('Download Grand Workshop Core Edition v0.9.1 on Fabric 1.21.1',[9854564]);
workshop.check('Download Core for Fabric 1.21.1',[],{edition:'Complete'});
workshop.close();
home.close();
console.log(JSON.stringify(stats));
