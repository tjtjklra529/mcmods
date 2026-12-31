// Exercise the real copy control without accessing a user's clipboard.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const {projects} = JSON.parse(read('catalog.json'));
const releases = new Map(projects.flatMap(p => p.files.map(f => [f.id,[p,f]])));
const origin = 'https://mcmods.esmp.app';
const counts = {projects:0, releases:0, otherRows:0, home:0, selections:0, editions:0, manual:0};
const scripts = new Map(['share-file','picker','addon-choice','filter'].map(k=>[k,read('assets/'+k+'.js')]));
const errors = [];
const fileParam = 'q';
const tick = () => new Promise(resolve=>setImmediate(resolve));

function open(route) {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => errors.push(e.message));
  const {window:w} = new JSDOM(read(route+'index.html'),{url:origin+'/'+route+'?extra=private#files',
    runScripts:'outside-only',virtualConsole});
  const doc = w.document, form = doc.querySelector('[data-filters]');
  const names = [...doc.scripts].map(script=>script.src.split('?')[0]);
  const start = names.indexOf(origin+'/assets/share-file.js');
  const picker = !route || route.startsWith('projects/') || route === 'server-plugins/';
  const addon = /^projects\/grand-workshop-(companions|cultivation|hearthworks|passageways|signalworks)\/$/.test(route);
  assert.equal(!!doc.querySelector('[data-addon-builds]'),addon,route);
  const order = addon ? ['share-file','picker','addon-choice','filter'] : picker ? ['share-file','picker','filter'] : ['share-file','filter'];
  assert(start>=0,route);
  assert.deepEqual(names.slice(start,start+order.length),order.map(k=>origin+'/assets/'+k+'.js'),route);
  const dialog = doc.getElementById('download-picker');
  assert.equal(!!dialog,picker,route);
  if (dialog) {
    dialog.showModal = () => {dialog.open=true;};
    dialog.close = () => {dialog.open=false;};
  }
  const copies = [];
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async t=>copies.push(t)}});
  order.forEach(k=>w.eval(scripts.get(k)));
  if (picker) assert(doc.querySelector('.pick-open, .quick-pick:not([hidden])'),route);
  assert.deepEqual(errors,[]);
  function set(fields) {
    for (const control of form.querySelectorAll('[name]')) {
      const expected = fields[control.name] || '';
      control.value = expected;
      assert.equal(control.value,expected,control.name+' on '+route);
    }
    form.dispatchEvent(new w.Event('input',{bubbles:true}));
  }
  async function check(row,id,choice={}) {
    const [p,f] = releases.get(id);
    assert(row && !row.closest('[hidden]'),String(id));
    const button = row.querySelector('button.share-release');
    assert.equal(button.type,'button');
    assert.equal(row.querySelectorAll('.share-release').length,1);
    assert.equal(row.querySelector('a.button').href,f.downloadUrl);
    const before = w.location.href;
    button.click();
    await tick();
    assert.equal(w.location.href,before);
    assert.equal(copies.length,1,id+' '+route);
    const value = copies.pop();
    const u = new URL(value);
    assert.equal(u.origin+u.pathname,origin+'/projects/'+p.slug+'/');
    assert.equal(u.hash,'#file-'+id);
    assert.deepEqual([...u.searchParams],[[fileParam,String(id)],...Object.entries(choice)],value);
    assert.equal(button.querySelector('[role=status]').textContent,'Link copied');
    assert.deepEqual(errors,[]);
    return value;
  }
  return {w, doc, set, check};
}

(async()=>{
  const home = open('');
  for (const route of [...projects.map(p=>'projects/'+p.slug+'/'),'resource-packs/','server-plugins/','collections/']) {
    const ui = open(route);
    const rows = [...ui.doc.querySelectorAll('li.file[data-record]')];
    const project = route.startsWith('projects/');
    if (project) {
      counts.projects++;
      assert.equal(rows.length,projects.find(p=>'projects/'+p.slug+'/'===route).files.length);
    }
    for (const row of rows) {
      const id = Number(row.id.slice(5));
      await ui.check(row,id);
      if (!project) { counts.otherRows++; continue; }
      counts.releases++;
      home.set({q:'#'+id});
      await home.check(home.doc.querySelector('[data-file-match="'+id+'"]'),id);
      counts.home++;
    }
    if (project) {
      for (const row of rows) {
        const d=row.dataset,id=Number(row.id.slice(5));
        const pairs=d.pairs ? d.pairs.split('|') : d.game.split('|').flatMap(g=>(d.loader||'').split('|').map(l=>g+'~'+l));
        for (const value of pairs) {
          const [game,loader] = value.split('~');
          const fields = loader ? {game,loader} : {game};
          ui.set({q:'#'+id,...fields});
          await ui.check(row,id,fields);
          counts.selections++;
        }
        for (const edition of (d.edition||'').split('|').filter(Boolean)) {
          ui.set({q:'#'+id,edition});
          await ui.check(row,id,{edition});
          counts.editions++;
        }
      }
    }
    ui.w.close();
  }
  const ui = open('projects/cinder-tyrant/');
  const row=ui.doc.getElementById('file-10231014'),button=row.querySelector('button.share-release');
  let done;
  ui.w.navigator.clipboard.writeText=()=>new Promise(resolve=>{done=resolve;});
  button.click();
  ui.set({game:'1.21.8'});
  done();
  await tick();
  assert.equal(button.querySelector('[role=status]').textContent,'Copy file link');
  for (const mock of [undefined,async()=>{throw Error('No clipboard');}]) {
    ui.w.navigator.clipboard.writeText=mock;
    button.focus();
    button.click();
    await tick();
    const field = row.querySelector('.share-manual input');
    assert(field.readOnly && field.value===origin+'/projects/cinder-tyrant/?q=10231014&game=1.21.8#file-10231014');
    assert.equal(field.selectionEnd-field.selectionStart,field.value.length);
    assert.equal(button.querySelector('[role=status]').textContent,'Copy file link');
    ui.set({game:'1.21.1'});
    assert(!ui.doc.querySelector('.share-manual'));
    ui.set({game:'1.21.8'});
    counts.manual++;
  }
  ui.w.close();
  home.w.close();
  assert.equal(counts.home,releases.size);
  assert.equal(counts.releases,releases.size);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(counts));
})().catch(err=>{console.error(err);process.exitCode=1;});
