// Check catalog editions separately from filenames. Run after rebuilding the site.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const {projects} = JSON.parse(read('catalog.json'));
const workshop = projects.find(p => p.id === 1700306);
const files = new Map(workshop.files.map(f => [f.id, f]));
const script = read('assets/filter.js');
const route = 'projects/grand-workshop/';
const stats = {indexed:0, sources:0, shared:0, packs:0, unlabelled:0, oldNames:0, searches:0, rejected:0, restored:0};
function editions(file) {
  if (file.role === 'Resource pack') return [];
  if (file.role === 'Data pack') {
    if(file.workshopTimber || file.workshopOffcuts) {
      assert.deepEqual(file.sharedWorkshopEditions,['Complete','Core']);
      return ['Complete','Core'];
    }
    assert.equal(file.edition,'Complete');
    assert.equal(files.get(file.parentId).edition,'Complete');
    return ['Complete'];
  }
  if (file.role === 'Source') {
    const parent = files.get(file.parentId);
    assert.equal(parent.role, 'Primary');
    return file.sharedWorkshopEditions || [file.edition || parent.edition];
  }
  assert.equal(file.role, 'Primary');
  return file.edition ? [file.edition] : [];
}
function open(folder = '', search = '') {
  const {window:w} = new JSDOM(read(folder+'index.html'), {
    url:'https://mcmods.esmp.app/'+folder+search, runScripts:'outside-only'
  });
  const doc = w.document;
  const errors = [];
  w.addEventListener('error', event => errors.push(event.message));
  w.eval(script);
  const form = doc.querySelector('[data-filters]');
  function check(q, expected, filters = {}) {
    if (q !== null) {
      for (const control of form.querySelectorAll('[name]')) {
        const value = control.name === 'q' ? q : filters[control.name] || '';
        control.value = value;
        assert.equal(control.value, value);
      }
      form.dispatchEvent(new w.Event('input', {bubbles:true}));
      assert.equal(new URL(w.location.href).searchParams.get('q'), q);
    } else stats.restored++;
    const here = w.location.href;
    assert.deepEqual(errors, [], here);
    const visible = selector => [...doc.querySelectorAll(selector)].filter(el => !el.closest('[hidden]'));
    const matches = visible('[data-file-match], [data-record], [data-pack-match]');
    const ids = matches.map(row => {
      const id = Number(row.dataset.fileMatch || row.dataset.id || row.id.replace('file-', ''));
      const file = files.get(id);
      assert(file, 'Unexpected match at '+here);
      assert.equal(row.querySelector('a.button[href*="/download/"]').href, file.downloadUrl, here);
      if (row.dataset.fileMatch) {
        const detail = row.querySelector('a:not(.button)');
        assert.equal(detail.pathname+detail.hash, '/'+route+'#file-'+id);
        const label = row.querySelector('.file-editions');
        assert.equal(label?.textContent || '', editions(file).join(' and '), here);
        const selection = new URL(detail.href).searchParams.get('edition');
        if (selection) assert(editions(file).includes(selection), here);
      }
      return id;
    });
    assert.deepEqual(ids, expected, here);
    assert.equal(doc.querySelector('[data-empty]').hidden, !!expected.length, here);
    if (!expected.length) {
      assert.equal(visible('a.button[href*="/download/"]').length, 0, here);
      stats.rejected++;
    }
    stats.searches++;
    return w.location.search;
  }
  return {doc,check,close:()=>w.close()};
}
const home = open();
const page = open(route);
const index = JSON.parse(home.doc.querySelector('[data-file-index]').textContent);
for (const project of index.projects) {
  for (const [id,,,,,,labels = []] of project.files) {
    stats.indexed++;
    const f = files.get(id);
    assert.deepEqual(labels, f ? editions(f) : [], 'Homepage #'+id);
    if (!f) continue;
    const row = page.doc.getElementById('file-'+id);
    assert.equal(row.dataset.edition || '', labels.join('|'), 'Project #'+id);
    if (f.role === 'Source') stats.sources++;
    if (f.role === 'Resource pack') stats.packs++;
    if (labels.length === 2) stats.shared++;
    if (f.role === 'Primary' && !f.edition) stats.unlabelled++;
    if (f.role === 'Primary' && f.edition && !f.filename.startsWith('grand-workshop-'+f.edition.toLowerCase()+'-')) stats.oldNames++;
    for (const choice of ['Core','Complete']) {
      const expected = labels.includes(choice) ? [id] : [];
      home.check(choice+' #'+id, expected);
      page.check(choice+' #'+id, expected);
    }
  }
}
assert.equal(stats.oldNames, 46);
assert.equal(stats.unlabelled, 9);
assert.equal(stats.shared, 10);
assert.equal(stats.packs, 21);
for (const view of [home,page]) {
  view.check('Grand Workshop Core #9861917',[9861917]);
  view.check('Grand Workshop Complete #9861917',[]);
  view.check('Grand Workshop #9861917',[9861917]);
  view.check('Grand Workshop #10231014',[]);
  view.check('Grand Workshop Core 26.3 Fabric '+files.get(9861917).downloadUrl,[9861917]);
  view.check('Grand-Workshop Complete Edition #10226519',[10226519]);
  for (const id of [9861917,9364942,10226519,10225937,10268579,9983912,8909449,10018637]) {
    const f = files.get(id);
    for (const choice of ['Core','Complete']) {
      const expected = editions(f).includes(choice) ? [id] : [];
      for (const phrase of [f.name, f.filename, f.downloadUrl, f.pageUrl+'?via=share#files']) {
        view.check(choice+' Edition '+phrase,expected);
        view.check(phrase+' '+choice,expected);
      }
    }
  }
  for (const [loader,id] of [['Forge',10226519], ['NeoForge',10225937]]) {
    for (const edition of ['Core','Complete']) {
      const all = loader === 'NeoForge' && edition === 'Complete' ? [10266826,id] : [id];
      view.check('Grand Workshop '+edition+' 1.21 '+loader+' source',all);
      view.check('Grand Workshop '+edition+' source v0.0.1 1.21 '+loader,[id]);
    }
  }
  view.check('Complete #10268579 Fabric 1.21.1',[10268579]);
  view.check('Complete #10268579 Fabric 1.21.1',[],{loader:'Forge'});
  view.check('Core #9861917 Fabric 26.3',[],{game:'1.21.1'});
  view.check('Core #10231014',[]);
  view.check('Complete '+files.get(9364942).pageUrl.replace('grand-workshop/', 'other/'),[]);
  view.check('Core '+files.get(9861917).downloadUrl.replace('www.curseforge.com','other.example'),[]);
  view.check('Grand Workshop Complete v0.9.3 1.21.1 Fabric source',[10268579]);
  view.check('Grand Workshop Core v0.9.3 1.21.1 Fabric source',[]);
  const saved = view.check('Complete '+files.get(9364942).name+' Fabric 1.21.1',[9364942]);
  const reopened = open(view === page ? route : '', saved);
  reopened.check(null,[9364942]);
  reopened.close();
}
page.check('#10226519',[10226519],{edition:'Complete',role:'Source'});
page.check('#10226519',[],{edition:'Complete',role:'Primary'});
page.check('Core #9861917',[],{edition:'Complete'});
home.check('Core #10226519',[],{kind:'Resource pack'});
home.check('#10018637',[10018637]);
home.check('Core #9861917 Fabric 26.3',[9861917]);
const detail = new URL(home.doc.querySelector('[data-file-match] a:not(.button)').href);
assert.equal(detail.searchParams.get('edition'),'Core');
assert.equal(detail.searchParams.get('game'),'26.3');
assert.equal(detail.searchParams.get('loader'),'Fabric');
page.close();
home.close();
console.log(JSON.stringify(stats));
