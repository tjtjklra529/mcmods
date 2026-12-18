// node check-edition-phrases.cjs [--root HOME_SNAPSHOT] [filter.js]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const args = process.argv.slice(2);
const root = path.resolve(args[0] === '--root' ? args.splice(0, 2)[1] :
  process.env.MCMODS_HOME_SNAPSHOT || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8');
const code = read(args[0] || 'assets/filter.js');
const {projects} = JSON.parse(read('catalog.json'));
const files = new Map(projects.flatMap(p => p.files.map(f => [f.id, f])));
const stats = {projects:0, searches:0, empty:0, links:0, shared:0};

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
      assert.equal(new URL(w.location.href).searchParams.get('q'), q);
    } else stats.shared++;
    assert.deepEqual(errors, [], w.location.href);
    stats.searches++;
    return [...d.querySelectorAll('a.button[href*="/download/"]')].filter(a => !a.closest('[hidden]')).map(a => {
      const id = Number(a.pathname.split('/').pop());
      assert.equal(a.href, files.get(id).downloadUrl, w.location.href);
      stats.links++;
      return id;
    });
  }
  function check(q, ids, filters) {
    assert.deepEqual(find(q, filters), ids, w.location.href);
    assert.equal(d.querySelector('[data-empty]').hidden, !!ids.length, w.location.href);
    if (!ids.length) stats.empty++;
  }
  return {find, check, saved:()=>w.location.search, close:()=>w.close()};
}

const home = open();
for (const project of projects) {
  const file = project.files.find(f => f.role === 'Primary');
  const [game, loader] = file.testedPlatforms?.[0] || [file.gameVersions[0],file.loaders[0]];
  const suffix = loader ? ' '+loader : '';
  const page = open(project.slug);
  for (const view of [home,page]) {
    const expected = view.find(project.name+' '+game+suffix);
    assert(expected.includes(file.id), project.name);
    view.check(project.name+' for Minecraft Java Edition '+game+suffix,expected);
    view.check('Download '+project.name+' on Minecraft: '+game+suffix,expected);
  }
  stats.projects++;
  page.close();
}
assert.equal(stats.projects,18);

const mod = open('cinder-tyrant');
const f = files.get(10231014);
for (const view of [home,mod]) {
  const expected = view === home ? [f.id] : [f.id,9564570];
  view.check('Cinder Tyrant Mod for Minecraft Java Edition 1.21.8 Fabric Loader',expected);
  view.check('Cinder Tyrant Mod for MC:1.21.8 (Fabric Loader)',expected);
  view.check('Cinder Tyrant Mod for Minecraft: Java Edition 1.21.8 Loader: Fabric',expected);
  view.check('Cinder Tyrant Mod v1.2.1 Minecraft version 1.21.8 Fabric Loader',[f.id]);
  const shared = open(view === home ? '' : 'cinder-tyrant',view.saved());
  shared.check(null,[f.id]);
  shared.close();
  view.check('boss on MC: 1.12.2 Legacy Fabric Loader',[9578262]);
  view.check('boss on Minecraft Java 1.12.2 Fabric Loader',[]);
  view.check('boss for Minecraft Java Edition v1.2.1',[9578508]);
  view.check('boss v1.2.1 for Minecraft Java Edition 1.2.1',[]);
  view.check('boss for Minecraft Bedrock Edition 1.21.8 Fabric Loader',[]);
  view.check('boss for Minecraft Java Edition 1.21.60 Fabric Loader',[]);
  view.check('boss for Minecraft Java Edition 1.21.8 Fabric Loader',[],{game:'1.21.7'});
  view.check('boss for Java Edition 1.21.8 Fabric Loader',[],{loader:'Forge'});
  view.check('boss for Java Edition 1.21.8 Fabric Loader Forge',[]);
  view.check(files.get(10239924).filename,[10239924]);
  for (const key of [f.filename,f.pageUrl,f.downloadUrl+'?via=share#files']) {
    view.check(key,[f.id]);
    view.check(key,[],{game:'1.21.7'});
  }
}
mod.close();
const server = open('cinder-tyrant-server-edition');
const workshop = open('grand-workshop');
for (const view of [home,server]) {
  view.check('Cinder Tyrant: Server Edition Plugin v0.0.5 for Minecraft Java Edition 1.21.8 Paper',[10227148]);
  view.check('Cinder Tyrant: Server Edition Plugin for Minecraft Java Edition 1.21.8 Fabric Loader',[]);
}
for (const view of [home,workshop]) {
  view.check('Grand Workshop Core Edition v0.9.1 on Fabric Loader Minecraft Java Edition 1.21.1',[9854564]);
  view.check('Grand Workshop Core Edition for Minecraft Java Edition 1.21.1 Paper',[]);
  const complete = view.find('Grand Workshop Complete 1.21.1 Fabric');
  assert(complete.includes(10268495));
  view.check('Grand Workshop Complete for Minecraft Java Edition 1.21.1 Fabric Loader',complete);
}
for (const view of [home,server,workshop]) view.close();
console.log(JSON.stringify(stats));
