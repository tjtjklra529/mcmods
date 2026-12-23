// Compare project labels copied from a download plan with the full catalog.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const {projects} = JSON.parse(read('catalog.json'));
const script = read('assets/filter.js');
const counts = {projects:0, home:0, project:0, library:0, formats:0, exclusions:0, aliases:0, restored:0};
function open(folder = '', initial = '') {
  const {window:w} = new JSDOM(read(folder+'index.html'), {
    url:'https://mcmods.esmp.app/'+folder+(initial ? '?q='+encodeURIComponent(initial) : ''), runScripts:'outside-only'
  });
  const doc = w.document;
  const errors = [];
  w.addEventListener('error', event => errors.push(event.message));
  w.eval(script);
  const form = doc.querySelector('[data-filters]');
  const visible = q => [...doc.querySelectorAll(q)].filter(x => !x.closest('[hidden]'));
  function search(query,filters = {}) {
    if (query !== null) {
      for (const control of form.querySelectorAll('[name]')) {
        const value = control.name === 'q' ? query : filters[control.name] || '';
        control.value = value;
        assert.equal(control.value,value,control.name);
      }
      form.dispatchEvent(new w.Event('input',{bubbles:true}));
    }
    assert.equal(new URL(w.location).searchParams.get('q'), query ?? initial);
    assert.deepEqual(errors, [], query);
    return visible('[data-record],[data-file-match],[data-pack-match]');
  }
  function check(query, file, group = file ? 'formats' : 'exclusions',filters) {
    const matches = search(query,filters);
    const ids = matches.map(x=>Number(x.dataset.fileMatch || x.dataset.id || x.id.slice(5)));
    const ref = folder+' '+(query ?? initial);
    assert.deepEqual(ids,file ? [file.id] : [],ref);
    assert.equal(doc.querySelector('[data-empty]').hidden,!!file,ref);
    if (file) {
      const row = matches[0];
      assert.equal(row.querySelector('a.button[href*="/download/"]').href,file.downloadUrl,ref);
      if (!folder) assert.equal(row.querySelector('a:not(.button)').hash,'#file-'+file.id,ref);
    } else assert.equal(visible('a.button[href*="/download/"]').length,0,ref);
    counts[group]++;
  }
  return {check,search,close:()=>w.close()};
}
const home = open();
const byId = new Map(projects.flatMap(p=>p.files.map(f=>[f.id,f])));
const sample = byId.get(10231014);
for (const [i,p] of projects.entries()) {
  const page = open('projects/'+p.slug+'/');
  const first = p.files.find(f=>f.role==='Primary');
  const wrong = projects[(i+1)%projects.length];
  counts.projects++;
  for (const f of p.files) {
    const query = p.name+' #'+f.id;
    home.check(query,f,'home');
    page.check(query,f,'project');
  }
  for (const view of [home,page]) {
    view.check(p.slug+' '+first.pageUrl,first);
    view.check(p.name+' '+first.filename,first);
    view.check(first.downloadUrl+' '+p.name,first);
    view.check(p.name+' file ID: '+first.id,first);
    view.check(wrong.name+' #'+first.id,null);
    view.check(p.name+' '+wrong.projectUrl+'/files/'+first.id,null);
    view.check(p.name+' #'+first.id+' Minecraft 1.99.99',null);
    view.check(p.name+' #'+first.id+' #'+wrong.files[0].id,null);
  }
  page.close();
}
for (const [route,role] of [['server-plugins/','Server plugin'],['resource-packs/','Resource pack']]) {
  const library = open(route);
  for (const p of projects) for (const f of p.files) {
    if ((p.kind===role && f.role==='Primary') || (role==='Resource pack' && f.role==='Resource pack'))
      library.check(p.name+' #'+f.id,f,'library');
  }
  library.close();
}
const named = 'Cinder Tyrant 10231014 Fabric 1.21.8';
home.check(named,sample);
home.check('Cinder Tyrant #10231014 NeoForge',null);
home.check('Cinder Tyrant #10231014',null,'exclusions',{kind:'Server plugin'});
home.check('Cinder Tyrant #10231014',null,'exclusions',{game:'1.21.1'});
home.check('Cinder Tyrant #10231014',null,'exclusions',{loader:'Forge'});
home.check('Cinder Tyrant #10231014 Fabric',null,'exclusions',{loader:'Quilt'});
home.check('Cinder Tyrant '+sample.cdnUrl,sample);
home.check('Cinder Tyrant '+sample.pageUrl.replace('curseforge.com','example.org'),null);
home.check('Cinder Tyrant '+sample.cdnUrl.replace('.jar','-wrong.jar'),null);
home.check('Cinder Tyrant '+sample.pageUrl.replace('/cinder-tyrant/','/carry-quarry/'),null);
home.check('Cinder Tyrant #9964750',byId.get(9964750));
home.check('Grand Workshop Hearthworks #10258100',byId.get(10258100));
home.check('Carry and Quarry #10265204',byId.get(10265204));
home.check('Cinder Tyrant: Server Edition #10227275',byId.get(10227275));
home.check('Grand Workshop Core Complete #10268495',null);
home.check('cindertyrant_server_hud #10227148',null);
home.check('cindertyrant_server_hud #10227275',byId.get(10227275));
home.check('moreores_quilt #8909876',null);
home.check('Grand Workshop #1700638',null);
home.check('Grand Workshop Core #10268495',null);
home.check('Grand Workshop Complete #10268495',byId.get(10268495));
for (const [alias,id,slug] of [
  ['carryandquarry',10265204,'carry-quarry'],['grandworkshop',10268495,'grand-workshop'],
  ['gw_hearthworks',10258100,'grand-workshop-hearthworks'],
  ['cindertyrant',10231014,'cinder-tyrant'],['cindertyrant',10227148,'cinder-tyrant-server-edition'],
  ['moreores_quilt',10003144,'more-ores-more-fun']
]) {
  const file=byId.get(id);
  home.check(alias+' #'+id,file,'aliases');
  const cards = home.search(alias+' '+file.loaders[0]+' '+file.gameVersions[0]);
  assert.deepEqual(cards.map(card=>card.querySelector('[data-project-files]')?.pathname),['/projects/'+slug+'/'],alias);
  counts.aliases++;
}
const hud = home.search('cindertyrant_server_hud');
assert(hud.length && hud.every(x=>byId.get(Number(x.dataset.fileMatch))?.role==='Optional client HUD'));
counts.aliases++;
for (const folder of ['', 'projects/cinder-tyrant/']) {
  const view = open(folder,named);
  view.check(null,sample,'restored');
  view.close();
}
home.close();
assert.equal(counts.home,byId.size);
assert.equal(counts.project,byId.size);
console.log(JSON.stringify(counts));
