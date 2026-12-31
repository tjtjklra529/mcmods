'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {JSDOM} = require('jsdom');
const {resolve,findSetups,alternatives} = require('../assets/install.js');
const read = file => fs.readFileSync(path.resolve(__dirname,'..',file),'utf8');
const html = read('install/index.html'), script = read('assets/install.js');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const cinder='cinder-tyrant', carry='carry-quarry', useful='useful-stuff-survival-tools';
const complete='grand-workshop-complete', core='grand-workshop-core', hearth='grand-workshop-hearthworks';
const projects = Object.keys(data.projects);
const targets = mods => findSetups(data,mods).map(r=>r.target);
for (const bad of [[],['constructor'],[cinder,'unknown'],['__proto__']]) assert.deepEqual(targets(bad),[]);
assert.deepEqual(targets([carry,cinder,carry]),targets([cinder,carry]));
for(const key of projects) {
  const valid=Object.keys(data.rows).filter(t=>resolve(data,t,[key]).mods);
  assert.deepEqual(targets([key]),valid);
  assert.ok(valid.length);
}
assert.deepEqual(targets([cinder,useful]),[]);
assert.deepEqual(targets([complete,hearth]),[]);
assert.deepEqual(alternatives(data,[complete,hearth,core]).map(a=>a.remove),[[hearth,core],[complete]]);
assert.ok(findSetups(data,[hearth]).every(a=>a.result.autoCore));
const broken = JSON.parse(JSON.stringify(data));
broken.builds[broken.rows['1.21.1|Fabric'][hearth]].core = -1;
assert.ok(!findSetups(broken,[hearth]).some(r=>r.target==='1.21.1|Fabric'));

function visit(search) {
  const dom = new JSDOM(html,{url:'https://mcmods.esmp.app/install/'+search,runScripts:'outside-only'});
  const w = dom.window, d = w.document;
  w.eval(script);
  const el = id => d.getElementById(id);
  const all = selector => [...d.querySelectorAll(selector)];
  const click = id => el(id).click();
  const pick = k => d.querySelector('#find-choices input[value="'+k+'"]').click();
  const set = (id,val) => {
    el(id).value = val;
    assert.equal(el(id).value,val);
    el(id).dispatchEvent(new w.Event('change',{bubbles:true}));
  };
  const draft = () => all('#find-choices input:checked').map(i=>i.value).sort();
  const menu = () => [...el('find-target').options].map(o=>o.value);
  const current = () => [w.location.href,el('game').value,el('loader').value,el('downloads').innerHTML];
  const ids = () => all('#required li').map(n=>Number(n.dataset.file)).sort((a,b)=>a-b);
  return {w,d,el,all,click,pick,set,draft,menu,current,ids};
}
{
  const {w,d,el,all,click,pick,set,draft,menu,current,ids} = visit('#find');
  assert.ok(el('find').open && !el('check').open);
  assert.equal(all('#find-choices input').length,projects.length);
  assert.ok(all('#find-choices input').every(i=>i.getAttribute('aria-label')===data.projects[i.value].name));
  const start = current();
  assert.ok(el('find-apply').disabled && el('find-options').hidden);
  pick(cinder);
  assert.deepEqual(menu(),targets([cinder]));
  for(const loader of data.platforms) {
    const matches=targets([cinder]).filter(t=>t.endsWith('|'+loader));
    if(!matches.length) continue;
    set('find-loader',loader);
    assert.deepEqual(menu(),matches);
  }
  set('find-loader','Fabric');
  pick(carry);
  set('find-target','1.21.1|Fabric');
  // Only the client packs assigned to these exact JARs belong in this list.
  // World data packs have a separate installation path.
  const files = new Map(JSON.parse(read('catalog.json')).projects.flatMap(p => p.files.map(f => [f.id,f])));
  const packs = new Set([9964750,9982079].flatMap(id => Object.entries(files.get(id))
    .filter(([key,value]) => /^optional.*Id$/.test(key) && files.get(value)?.role === 'Resource pack')
    .map(([,value]) => value)));
  for (const id of [9972876,10731233,9965246]) assert.ok(packs.has(id),'missing pack #'+id);
  assert.match(el('find-files').textContent,new RegExp('3 required files, '+packs.size+' optional.*shared Fabric API'));
  assert.deepEqual(current(),start);
  click('find-apply');
  assert.equal(d.activeElement,el('downloads'));
  assert.ok(!el('find').open);
  assert.deepEqual(ids(),[8786256,9964750,9982079]);
  const extras=all('#extra-list li').map(n=>Number(n.dataset.file));
  assert.equal(extras.length,packs.size);
  assert.deepEqual(new Set(extras),packs);
  assert.equal(w.location.hash,'');
  assert.equal(new URL(w.location.href).searchParams.get('mods'),cinder+','+carry);
  const saved=current();
  el('find').open=true;
  click('find-clear');
  assert.ok(el('find-apply').disabled);
  click('find-restore');
  assert.deepEqual(draft(),[cinder,carry].sort());
  pick(carry);
  assert.match(el('find-change').textContent,/Carry & Quarry/);
  pick(useful);
  assert.ok(el('find-apply').disabled && el('find-options').hidden);
  assert.deepEqual(menu(),[]);
  assert.equal(all('#find-fixes button').length,2);
  all('#find-fixes button').find(a=>a.textContent.includes('Useful Stuff')).click();
  assert.deepEqual(draft(),[cinder]);
  assert.deepEqual(current(),saved);
  set('find-loader','Quilt');
  set('find-target','1.20.1|Quilt');
  click('find-apply');
  assert.ok(ids().includes(9854907));
  assert.equal(el('loader').value,'Quilt');
  assert.equal(el('game').value,'1.20.1');
  w.close();
}
{
  const {w,d,el,all,pick,click,set,draft,current,ids} = visit('?game=1.21.1&loader=Forge&mods='+cinder);
  const before = current();
  all('#notice button').find(b=>/Find versions/.test(b.textContent)).click();
  assert.equal(d.activeElement,el('find').querySelector('summary'));
  assert.deepEqual(draft(),[cinder]);
  click('find-clear');
  pick(complete);pick(hearth);
  assert.ok(el('find-apply').disabled);
  assert.match(el('find-status').textContent,/Workshop edition/);
  all('#find-fixes button').find(b=>b.textContent==='Remove Complete').click();
  assert.deepEqual(draft(),[hearth]);
  set('find-target','1.21.1|Forge');
  assert.match(el('find-files').textContent,/Workshop Core/);
  assert.deepEqual(current(),before);
  click('find-apply');
  assert.deepEqual(ids(),[9971993,10018941]);
  assert.match(el('notice').textContent,/English Core/);
  assert.equal(new URL(w.location.href).searchParams.get('mods'),hearth);
  w.close();
}
{
  const {w,el,all,draft} = visit('?mods='+cinder+',unknown#find');
  assert.ok(el('find-apply').disabled);
  assert.match(el('find-status').textContent,/unknown/);
  all('#notice button')[0].click();
  assert.deepEqual(draft(),[cinder]);
  assert.ok(!el('find-apply').disabled);
  w.close();
}
console.log('Version finder checked '+projects.length+' choices, filters, drafts, shared libraries, edition fixes, old links and handoff.');
