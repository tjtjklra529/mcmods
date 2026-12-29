// Check recovery UI, routing and collisions with synthetic digest responses.
// check-release-files.cjs separately hashes archived files against these pins.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = name => fs.readFileSync(path.resolve(__dirname, '..', name), 'utf8');
const {projects} = JSON.parse(read('catalog.json'));
const files = new Map(projects.flatMap(p => p.files.map(f => [f.id, {...f,slug:p.slug,kind:p.kind}])));
const pins = JSON.parse(read('tools/release-digests.json'));
const scripts = ['filter','release-index','release-check'].map(n => read('assets/'+n+'.js'));
const summary = {files:0,companions:0,collisions:0,filters:0,wrongSize:0,digests:0};
const errors = [];
const home = 'https://mcmods.esmp.app/';
const next = () => new Promise(resolve => setImmediate(resolve));

function page(route = '', secure = true) {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => errors.push(e.message));
  const {window:w} = new JSDOM(read(route+'index.html'), {
    url: home+route+'?game=1.21&loader=NeoForge', runScripts:'outside-only', virtualConsole
  });
  w.fetch = () => {errors.push('Unexpected request');};
  w.XMLHttpRequest = class {constructor() {errors.push('Unexpected request');}};
  const d = w.document;
  if (secure) Object.defineProperty(w.crypto,'subtle',{value:{
    async digest(name, bytes) {
      summary.digests++;
      assert.equal(name,'SHA-256');
      return Buffer.from(bytes,'hex');
    }
  }});
  w.File.prototype.arrayBuffer = () => {throw Error('Missing fixture');};
  const tags = [...d.scripts].map(el=>el.src);
  const position = name => tags.findIndex(src=>src.includes('/assets/'+name+'.js?v='));
  assert(position('release-index')>=0 && position('release-index')<position('release-check'));
  for (const script of scripts) w.eval(script);
  assert.equal(w.PixistoneReleases.length,files.size);
  return w;
}

function fixture(id, replacement = pins[id]) {
  const file = files.get(id);
  return {size:file.bytes, name:'renamed-' + id + '.zip', arrayBuffer:async()=>replacement};
}

async function select(w, box, file) {
  const input = box.querySelector('input[type=file]');
  const check = box.querySelector('button');
  assert(input && check && !check.disabled);
  Object.defineProperty(input,'files',{value:[file],configurable:true});
  input.dispatchEvent(new w.Event('change',{bubbles:true}));
  while (check.disabled) await next();
  return box.querySelector('p[role=status]');
}

function verifyResult(status, file, card=false) {
  assert.equal(status.dataset.outcome,card?'different':'match',String(file.id));
  const panel = status.querySelector('.release-result');
  assert(panel);
  const type = file.role==='Primary' ? file.kind : file.role;
  assert.equal(panel.querySelector('b').textContent,file.name);
  assert.equal(panel.querySelector('bdi').textContent,file.filename);
  assert(panel.textContent.includes(type));
  if(file.role==='Data pack'){
    assert.match(panel.textContent,/World host only/);
    assert.match(panel.textContent,/CurseForge attachment parent/);
    assert.doesNotMatch(panel.textContent,/Related mod|Fabric \/|Forge \//);
  }
  if (file.role==='Source') assert(panel.textContent.includes('Editable code only'));
  if (file.role==='Optional client HUD') assert(panel.textContent.includes('only on the client'));
  const ids = file.parentId ? [file.id,file.parentId] : [file.id];
  const links = [...panel.querySelectorAll('a')];
  assert.deepEqual(links.map(a=>a.getAttribute('href')),ids.map(id=>
    '/projects/'+files.get(id).slug+'/?q='+id+'#file-'+id));
  for (const [i,link] of links.entries()) assert(link.textContent.endsWith('#'+ids[i]));
  assert(!panel.textContent.includes('renamed-'));
}

async function identify() {
  const w = page(), d=w.document;
  const box=d.getElementById('identify');
  assert.equal(box.querySelector('h3').textContent,'Identify a download');
  assert.equal(box.querySelector('button').textContent,'Choose file');
  assert(!box.closest('form') && !box.hidden);
  const start = w.location.href;
  const sizes=new Set();
  for (const file of files.values()) {
    const status=await select(w,box,fixture(file.id));
    verifyResult(status,file);
    if (file.parentId) summary.companions++;
    if (sizes.has(file.bytes)) summary.collisions++;
    sizes.add(file.bytes);
    summary.files++;
  }
  assert(summary.collisions>0 && summary.companions>0);
  const changed=await select(w,box,fixture(10265204,'00'.repeat(32)));
  assert.equal(changed.dataset.outcome,'different');
  assert(!changed.querySelector('a'));
  let reads=0;
  for (const size of [0,1,1e12]) {
    const unrecognized=await select(w,box,{size,arrayBuffer(){reads++;}});
    assert.equal(unrecognized.dataset.outcome,'different');
    assert(!unrecognized.querySelector('a'));
  }
  assert.equal(reads,0);
  const failure=await select(w,box,{size:files.get(10265204).bytes,arrayBuffer(){throw Error('read');}});
  assert(failure.textContent.includes('Could not read'));
  assert.equal(w.location.href,start);
  assert.equal(w.localStorage.length+w.sessionStorage.length,0);
  w.close();
  const fallback=page('',false);
  assert(fallback.document.querySelector('#identify a[href="/install/#check"]'));
  fallback.close();
}

async function cards() {
  const w=page('projects/carry-quarry/'),d=w.document;
  function open(id) {
    const details=d.querySelector('#file-'+id+' details');
    details.open=true;
    details.dispatchEvent(new w.Event('toggle'));
    return details.querySelector('.release-check');
  }
  const quick=open(10265204);
  const check=quick.querySelector('button');
  const recover=[...quick.querySelectorAll('button')].find(x=>x.textContent==='Identify this file');
  assert(recover.hidden);
  assert.equal((await select(w,quick,fixture(10265204))).dataset.outcome,'match');
  for (const id of [9982076,10269619,10227275,8918329,9978359,10227676]) {
    const reads=summary.digests;
    const status=await select(w,quick,fixture(id));
    assert.equal(status.dataset.outcome,'different');
    assert(!recover.hidden && !status.querySelector('a'));
    assert.equal(reads,summary.digests);
    recover.click();
    while(check.disabled) await next();
    verifyResult(status,files.get(id),true);
    assert(recover.hidden && summary.digests===reads+1);
    summary.wrongSize++;
  }
  await select(w,quick,fixture(9982076));
  await select(w,quick,{size:1,arrayBuffer:()=>{throw Error('Unexpected read');}});
  assert(recover.hidden && !quick.querySelector('.release-result'));
  await select(w,quick,fixture(9982076));
  const details=quick.closest('details');
  details.open=false;
  details.dispatchEvent(new w.Event('toggle'));
  assert(recover.hidden);
  // These five material packs have identical lengths and different bytes.
  const equalSize=open(9965598);
  for (const id of [9965596,9965546,9965246,9965245]) {
    assert.equal(files.get(id).bytes,files.get(9965598).bytes);
    verifyResult(await select(w,equalSize,fixture(id)),files.get(id),true);
  }
  const unknown=await select(w,equalSize,fixture(9965598,'ff'.repeat(32)));
  assert.equal(unknown.dataset.outcome,'different');
  assert(!unknown.querySelector('a'));
  w.close();
}

function checkLinks() {
  // Exercise the query from each details link against the real project filters.
  for (const p of projects) {
    const w=page('projects/'+p.slug+'/');
    const d=w.document;
    const form=d.querySelector('[data-filters]');
    const rows=[...d.querySelectorAll('[data-record]')];
    for (const f of p.files) {
      for (const input of form.querySelectorAll('[name]')) input.value=input.name==='q'?String(f.id):'';
      form.dispatchEvent(new w.Event('input',{bubbles:true}));
      assert.deepEqual(rows.filter(n=>!n.hidden).map(n=>n.id),['file-'+f.id]);
      summary.filters++;
    }
    w.close();
  }
}

(async()=>{
  await identify();
  await cards();
  checkLinks();
  assert.equal(summary.files,files.size);
  assert.equal(summary.filters,files.size);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(summary));
})().catch(err=>{console.error(err);process.exitCode=1;});
