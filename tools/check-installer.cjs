'use strict';
const assert = require('node:assert/strict');
const {resolve,identify} = require('../assets/install.js');
const {JSDOM} = require('jsdom');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const read = file => fs.readFileSync(path.resolve(__dirname,'..',file),'utf8');
const html = read('install/index.html');
const data = JSON.parse(html.split('<script type="application/json" id="plan-data">')[1].split('</script>')[0]);
const code = read('assets/install.js');
const filter = read('assets/filter.js');
const base = 'https://mcmods.esmp.app';
const core = 'grand-workshop-core', complete = 'grand-workshop-complete';
const sorted = a => [...new Set(a)].sort((a,b) => a-b);
const all = Object.entries(data.rows);
assert.equal(all.length,127);
assert.equal(data.games.length,113);
assert.equal(Object.keys(data.pins).length,394);
const shared = {'1.20.1':8784061,'1.21.1':8786256,'26.2':8913446,'26.3':9078180};
let passed = 0, overlap = 0, merged = 0, missing = 0;
for (const [platform,options] of all) {
  const available = Object.keys(options);
  const [game,loader] = platform.split('|');
  for (const key of Object.keys(data.projects)) if (!available.includes(key)) {
    assert.deepEqual(resolve(data,platform,[key]),{missing:[key]});
    missing++;
  }
  for (let mask=1;mask<2**available.length;mask++) {
    const chosen = available.filter((k,i) => mask & (1<<i));
    const r = resolve(data,platform,chosen);
    const workshop = chosen.filter(k => k.startsWith('grand-workshop-'));
    if (chosen.includes(complete) && workshop.length > 1) {
      assert.deepEqual(r,{overlap:true});
      overlap++;
      continue;
    }
    const add = workshop.length && !chosen.includes(complete) && !chosen.includes(core);
    assert.equal(r.autoCore,Boolean(add));
    if (add) chosen.unshift(core);
    const mods = chosen.map(k => options[k]);
    const libraries = sorted(mods.flatMap(n => data.builds[n].required));
    const api = libraries.filter(n => data.libraries[n].project === 306612);
    const expected = libraries.filter(n => api.length <= 1 || !api.includes(n) || n === shared[game]);
    if (api.length > 1) {
      assert.equal(loader,'Fabric');
      assert.ok(api.includes(shared[game]));
      merged++;
    }
    assert.equal(r.unified,api.length > 1);
    assert.deepEqual(sorted(r.mods.map(m => m.id)),sorted(mods));
    assert.deepEqual(sorted(r.optional),sorted(mods.flatMap(n => data.builds[n].optional)));
    assert.deepEqual(sorted(r.libraries),expected);
    assert.equal(r.libraries.length,new Set(r.libraries.map(n => data.libraries[n].project)).size);
    assert.deepEqual(resolve(data,platform,[...chosen,...chosen]).mods,resolve(data,platform,chosen).mods);
    const files = [...r.libraries,...mods,...r.optional];
    assert.equal(files.length,sorted(files).length);
    passed++;
  }
}
for (const [n,[size,sha]] of Object.entries(data.pins)) {
  const id = Number(n);
  assert.deepEqual(identify(data.pins,[id],size,sha),[id]);
  assert.deepEqual(identify(data.pins,[id],size+1,sha),[]);
  assert.deepEqual(identify(data.pins,[id],size,'0'.repeat(64)),[]);
  assert.deepEqual(identify(data.pins,[],size,sha),[]);
}
function page(url,variant=html) {
  const install = url.startsWith('/install/');
  const dom = new JSDOM(install?variant:read(url.split('?')[0].slice(1)+'index.html'),{url:base+url,runScripts:'outside-only'});
  const w = dom.window, d = w.document;
  w.eval(install?code:filter);
  const one = q => d.querySelector(q);
  const many = q => [...d.querySelectorAll(q)];
  const set = (q,value) => {const e = one(q); e.value=value; assert.equal(e.value,value);e.dispatchEvent(new w.Event('change',{bubbles:true}));};
  return {w,d,one,many,set,ids:() => many('#required li').map(el => +el.dataset.file),close:() => w.close()};
}
function browse() {
  const home = page('/');
  const search = q => {
    const field = home.one('[name=q]');
    field.value = q;
    field.dispatchEvent(new home.w.Event('input',{bubbles:true}));
  };
  const links = () => home.many('[data-record] a[href*="/download/"]').filter(a => !a.closest('[hidden]')).map(a => a.href);
  for (const [version,loader,id] of [['1.0','Ornithe Fabric',9578516],['1.5','Legacy Fabric',9578476]]) {
    search('Cinder Tyrant Fabric '+version);
    assert.deepEqual(links(),[]);
    assert.ok(home.one('[data-runtime-help] a')?.textContent.includes(loader),'Missing '+loader);
    search('Cinder Tyrant '+loader+' '+version);
    assert.equal(links().length,1);
    assert.ok(links()[0].endsWith('/'+id));
    assert.equal(home.one('[data-runtime-help]'),null);
  }
  for (const loader of ['Fabric','Quilt']) {
    search('More Ores More Fun '+loader+' 1.20.1');
    assert.ok(links().length);
    assert.deepEqual(links(),[...new Set(links())]);
  }
  search('Cinder Fabric 1.21.1');
  const href = home.one('[data-installer]').href;
  assert.equal(new URL(href).searchParams.get('game'),'1.21.1');
  assert.equal(new URL(href).searchParams.get('loader'),'Fabric');
  search('Paper 1.21.1');
  assert.ok(home.one('[data-installer]').hidden);
  home.close();
  for (const path of ['/projects/grand-workshop/?edition=Core&game=1.21.1&loader=Forge','/projects/useful-stuff-tjtjklra529/?game=26.1.2&loader=Quilt']) {
    const p = page(path);
    const u = new URL(p.one('[data-installer]').href);
    assert.equal(u.searchParams.get('mods'),path.includes('grand')?core:'useful-stuff-survival-tools');
    const target = page(u.pathname+u.search);
    assert.ok(target.ids().includes(path.includes('grand')?10018941:9740320));
    p.close();
    target.close();
  }
}
const tick = () => new Promise(resolve => setImmediate(resolve));
async function exercise() {
  const denied = page('/install/?game=26.1.2&loader=Fabric&mods=useful-stuff-survival-tools');
  assert.deepEqual(denied.ids(),[]);
  assert.match(denied.one('#notice').textContent,/No matching/);
  denied.close();
  const p = page('/install/');
  assert.equal(p.one('#game').value,'1.21.1');
  assert.equal(p.one('#loader').value,'Fabric');
  assert.equal(p.one('#planner').hidden,false);
  assert.equal(p.one('#utils').hidden,true);
  p.one('#notice li button').click();
  assert.deepEqual(sorted(p.ids()),[8786256,9964750,9982079]);
  assert.equal(p.many('#extra-list li').length,2);
  assert.match(p.one('#notice').textContent,/Fabric Loader 0.19.5/);
  const sharedPlan = page(p.w.location.pathname+p.w.location.search);
  assert.deepEqual(sharedPlan.ids(),p.ids());
  sharedPlan.close();
  p.one('#copy-list').click();
  await tick();
  const copy = p.one('#copy-fallback').value;
  assert.ok(copy.includes(data.builds[9964750].filename));
  assert.ok(copy.includes('Optional resource packs'));
  let copied = '';
  p.w.navigator.clipboard = {writeText:async text => {copied=text;}};
  p.one('#share').click();
  await tick();
  assert.equal(copied,p.w.location.href);
  p.one('#clear').click();
  assert.deepEqual(p.ids(),[]);
  p.one('#notice li:last-child button').click();
  assert.deepEqual(sorted(p.ids()),[8786256,9126889,9854564,9972681]);
  p.one('#options input[value="'+complete+'"]').click();
  assert.deepEqual(p.ids(),[]);
  p.one('#notice button').click();
  assert.ok(p.ids().includes(10268495) && !p.ids().includes(9854564));
  p.set('#game','1.0');
  assert.deepEqual(p.ids(),[]);
  p.one('#pair-help button').click();
  assert.deepEqual(p.ids(),[]);
  p.one('#notice button').click();
  p.one('#options input').click();
  assert.ok(p.ids().includes(9578516));
  assert.match(p.one('#required').textContent,/Calamus 2/);
  p.close();
  for (const q of ['game=1.21.1&loader=Paper','game=1.0&loader=Fabric','game=1.21.1&loader=Fabric&mods=__proto__','game=1.99','mods=%3Cb%3E']) {
    const bad = page('/install/?mods=cinder-tyrant,'+(q.includes('mods=')?q.split('mods=')[1]:'')+'&'+q);
    assert.deepEqual(bad.ids(),[]);
    assert.ok(bad.one('#utils').hidden);
    bad.close();
  }
  const bytes = Buffer.from('local file test');
  const fake = JSON.parse(JSON.stringify(data));
  fake.pins[9964750] = [bytes.length,crypto.createHash('sha256').update(bytes).digest('hex')];
  const t = page('/install/?game=1.21.1&loader=Fabric&mods=cinder-tyrant',html.replace(/(<script type="application\/json" id="plan-data">).*?(<\/script>)/s,(_,start,end) => start+JSON.stringify(fake)+end));
  const select = files => {
    const input = t.one('#files');
    Object.defineProperty(input,'files',{value:files,configurable:true});
    input.dispatchEvent(new t.w.Event('change'));
  };
  const file = {size:bytes.length,name:'<img>.jar',arrayBuffer:async () => bytes};
  select([file]);
  assert.match(t.one('#progress').textContent,/Web Crypto/);
  Object.defineProperty(t.w.crypto,'subtle',{value:crypto.webcrypto.subtle});
  select([file,file,{...file,arrayBuffer:async () => Buffer.alloc(file.size)}, {...file,arrayBuffer:async () => {throw Error();}}, {...file,size:1}]);
  for(let n=0;n<100 && t.many('#results li').length<5;n++) await new Promise(resolve => setTimeout(resolve,5));
  assert.match(t.one('#progress').textContent,/1 of 2 required/);
  assert.equal(t.many('#results img').length,0);
  assert.match(t.one('#results').textContent,/Duplicate/);
  assert.match(t.one('#results').textContent,/Unable to read/);
  assert.equal(t.many('#results .unmatched').length,3);
  let release;
  select([{...file,arrayBuffer:() => new Promise(resolve => {release=resolve;})}]);
  t.one('#clear').click();
  release(bytes);
  await tick();
  assert.equal(t.one('#progress').textContent+t.one('#results').textContent,'');
  t.close();
  browse();
  console.log(JSON.stringify({passed,overlap,merged,missing,pins:394,dom:true}));
}
exercise().catch(error => {console.error(error);process.exitCode=1;});
