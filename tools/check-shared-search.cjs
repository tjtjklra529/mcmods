// Paste the published project's local URL into both search surfaces. No network access.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const { JSDOM } = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const { projects } = JSON.parse(read('catalog.json'));
const script = read('assets/filter.js');
const origin = 'https://mcmods.esmp.app';
const base = project => origin + '/projects/' + project.slug + '/';
const counts = { projects:0, home:0, project:0, platformPairs:0, libraries:0, rejected:0, restored:0 };
function open(page = origin + '/', initial = '') {
  const { window:w } = new JSDOM(read(new URL(page).pathname.slice(1) + 'index.html'), {
    url:page + (initial ? '?q='+encodeURIComponent(initial) : ''), runScripts:'outside-only'
  });
  const doc = w.document;
  const errors = [];
  w.addEventListener('error', event => errors.push(event.message));
  w.eval(script);
  const form = doc.querySelector('[data-filters]');
  const fixed = [...doc.querySelectorAll('[data-record],[data-pack-match]')];
  const results = doc.querySelector('[data-file-results] ul');
  const empty = doc.querySelector('[data-empty]');
  function search(query,filters = {}) {
    if (query !== null) {
      for (const field of form.querySelectorAll('[name]')) {
        const value = field.name === 'q' ? query : filters[field.name] || '';
        field.value = value;
        assert.equal(field.value,value,field.name);
      }
      form.dispatchEvent(new w.Event('input',{bubbles:true}));
    }
    assert.deepEqual(errors, [], query);
    assert.equal(new URL(w.location).searchParams.get('q'), query ?? initial);
    const visible = [...fixed,...(results?.children || [])].filter(row => !row.closest('[hidden]'));
    assert.equal(empty.hidden,Boolean(visible.length),page+' '+query);
    return visible;
  }
  function check(query,project,file,filters) {
    const matches = search(query,filters);
    const ref = page + ' ' + (query ?? initial);
    assert.deepEqual(matches.map(el=>Number(el.dataset.fileMatch || el.dataset.id || el.id.slice(5))),
      file ? [file.id] : [],ref);
    if (!file) {
      assert(![...doc.querySelectorAll('a.button[href*="/download/"]')].some(a=>!a.closest('[hidden]')),ref);
      counts.rejected++;
      return;
    }
    assert.equal(matches[0].querySelector('a.button[href*="/download/"]').href,file.downloadUrl,ref);
    if (page === origin + '/') {
      const target = new URL(matches[0].querySelector('a:not(.button)').href);
      assert.equal(target.origin + target.pathname,base(project),ref);
      assert.equal(target.hash,'#file-'+file.id,ref);
      return target;
    }
  }
  return { check,search,doc,close:()=>w.close() };
}
const home = open();
const index = JSON.parse(home.doc.querySelector('[data-file-index]').textContent);
const platforms = new Map(index.projects.flatMap(p=>p.files.map(f=>[f[0],index.platforms[f[3]]])));
for (const [i,p] of projects.entries()) {
  const here = base(p);
  const page = open(here);
  const other = base(projects[(i+1)%projects.length]);
  const cards = home.search(here);
  assert.deepEqual(cards.map(row=>row.querySelector('[data-project-files]')?.href),[here],here);
  assert.deepEqual(page.search(here+'#files').map(el=>Number(el.id.slice(5))).sort(),p.files.map(f=>f.id).sort(),here);
  page.check(other);
  for (const ui of [home,page]) ui.check(other+'#file-'+p.files[0].id);
  counts.projects++;
  for (const file of p.files) {
    const id = file.id;
    home.check(here+'?q='+id+'#file-'+id,p,file);
    counts.home++;
    page.check(here+'#file-'+id,p,file);
    counts.project++;
    for (const pair of platforms.get(id)) {
      const [game,loader] = pair.split('~');
      const params = new URLSearchParams({q:String(id)});
      if (game) params.set('game',game);
      if (loader) params.set('loader',loader);
      if (file.edition) params.set('edition',file.edition);
      const url = here+'?'+params+'#file-'+id;
      const details = home.check(url,p,file);
      for (const [key,value] of params) if (key !== 'q') assert.equal(details.searchParams.get(key),value,url);
      page.check(url,p,file);
      counts.platformPairs++;
    }
  }
  page.close();
}
for (const [path,kind] of [['server-plugins/','Server plugin'],['resource-packs/','Resource pack']]) {
  const ui = open(origin+'/'+path);
  for (const p of projects) for (const file of p.files) {
    if ((p.kind===kind && file.role==='Primary') || (kind==='Resource pack' && file.role===kind)) {
      ui.check(base(p)+'?q='+file.id+'#file-'+file.id,p,file);
      counts.libraries++;
    }
  }
  ui.close();
}
const boss = projects.find(p=>p.slug==='cinder-tyrant');
const sample = boss.files.find(f=>f.id===10231014);
const pathBoss = base(boss);
const page = open(pathBoss);
const shared = pathBoss+'?q=10231014&game=1.21.8&loader=Fabric#file-10231014';
for (const ui of [home,page]) {
  for (const value of [shared, 'Cinder Tyrant '+shared, pathBoss+'?q=%2310231014',
    pathBoss.slice(0,-1)+'#file-10231014', pathBoss+'?loader=Fabric#file-10231014']) ui.check(value,boss,sample);
  for (const bad of [shared+' #10267477', shared+' Minecraft 1.21.1', shared+' Quilt', 'Carry & Quarry '+shared,
    shared.replace('q=10231014','q=10267477'),shared.replace('game=1.21.8','game=1.21'),
    shared.replace('Fabric','Quilt'),shared.replace('Fabric','unlisted'),shared.replace('Fabric','Fabric&loader=Forge'),
    shared.replace('Fabric','Fabric&edition=Complete'),shared.replace('Fabric','Fabric&other=yes'),
    shared.replace('Fabric','Fabric&q=10267477'),shared.replace('q=10231014','q='),
    shared.replace('q=10231014','q=10231014%20Quilt'),pathBoss+'#file-999999999',
    shared.replace('mcmods.esmp.app','mcmods.esmp.app.example.org'),shared.replace('esmp.app','esmp.app@example.org'),
    shared.replace('mcmods.esmp.app','wiki.mcmods.esmp.app'),shared.replace('projects/','projects/unlisted/../'),
    shared.replace('https://','http://'),shared.replace('cinder-tyrant/','cinder-tyrant-server-edition/'),
    pathBoss+'?game=1.21.999#files',pathBoss+'?loader=1.21.1#files']) ui.check(bad);
  ui.check(shared,null,null,{game:'1.21'});
  ui.check(shared,null,null,{loader:'Quilt'});
}
page.close();
const workshop = projects.find(p=>p.slug==='grand-workshop');
const workshopPage = open(base(workshop));
const complete = base(workshop)+'?game=1.21.1&loader=Fabric&edition=Complete';
for (const ui of [home,workshopPage]) {
  ui.check(complete+'#file-10268495',workshop,workshop.files.find(f=>f.id===10268495));
  ui.check(complete.replace('Complete','Core')+'#file-10268495');
  ui.check(complete.replace('Complete','Core&edition=Complete')+'#file-10268495');
  assert(ui.search(complete+'#files').length>0);
}
workshopPage.check(complete+'#file-10268495',null,null,{edition:'Core'});
workshopPage.close();
for (const route of [origin+'/',pathBoss]) {
  const ui = open(route,shared);
  ui.check(null,boss,sample);
  counts.restored++;
  ui.close();
}
home.close();
console.log(JSON.stringify(counts));
